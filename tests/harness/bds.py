"""Headless Bedrock Dedicated Server harness for Simple Arsenal.

Usage (from the repo root, Python 3.10+, stdlib only):
  python -I tests/harness/bds.py setup            # create/refresh the test world + install packs
  python -I tests/harness/bds.py test [filter]    # run GameTests, exit 1 on any failure
  python -I tests/harness/bds.py profile [--players N] [--seconds S]
  python -I tests/harness/bds.py profile --world <world folder> [--at X Y Z]   # profile a copy of a real world
  python -I tests/harness/bds.py exec "cmd" ...   # start server, run console commands, print output

BDS location: env SA_BDS_DIR, else ../bds-<version> next to the repo (newest wins).
Everything the harness writes lives in the BDS folder and in tests/out/ (gitignored).
"""
import argparse
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nbt  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
TESTS = REPO / "tests"
OUT = TESTS / "out"
WORLD = "satest"
PORT = 19152  # not the default 19132, so it never collides with a local game/server

SERVER_PROPS = {
    "level-name": WORLD,
    "level-type": "FLAT",
    "level-seed": "1",
    "gamemode": "survival",
    "difficulty": "easy",
    "allow-cheats": "true",
    "online-mode": "false",
    "allow-list": "false",          # BDS refuses allow-list + offline mode
    "enable-lan-visibility": "false",
    "max-players": "40",
    "server-port": str(PORT),
    "server-portv6": str(PORT + 1),
    "default-player-permission-level": "operator",
    "content-log-file-enabled": "true",
    "content-log-console-output-enabled": "true",
    "emit-server-telemetry": "false",
    "texturepack-required": "false",
}

# Beta APIs experiment (needed by @minecraft/server-gametest and SimulatedPlayer)
EXPERIMENTS = {"gametest": 1, "experiments_ever_used": 1, "saved_with_toggled_experiments": 1}


def find_bds():
    env = os.environ.get("SA_BDS_DIR")
    if env:
        return Path(env)
    cands = sorted(REPO.parent.glob("bds-*"), key=lambda p: [int(x) for x in re.findall(r"\d+", p.name)])
    cands = [c for c in cands if (c / "bedrock_server.exe").exists() or (c / "bedrock_server").exists()]
    if not cands:
        sys.exit("No BDS found. Set SA_BDS_DIR or extract BDS to ../bds-<version>.")
    return cands[-1]


BDS = find_bds()
EXE = BDS / ("bedrock_server.exe" if os.name == "nt" else "bedrock_server")
WORLD_DIR = BDS / "worlds" / WORLD


# ---------------------------------------------------------------- server process
def _cpu_seconds(proc):
    """User + kernel CPU time of a child process (Windows)."""
    import ctypes
    from ctypes import wintypes
    c, e, k, u = (wintypes.FILETIME() for _ in range(4))
    ctypes.windll.kernel32.GetProcessTimes(wintypes.HANDLE(int(proc._handle)), ctypes.byref(c), ctypes.byref(e), ctypes.byref(k), ctypes.byref(u))
    return sum((t.dwHighDateTime << 32 | t.dwLowDateTime) for t in (k, u)) / 1e7


class Server:
    def __init__(self, log_name="server.log", echo=False):
        OUT.mkdir(parents=True, exist_ok=True)
        self.log = open(OUT / log_name, "w", encoding="utf-8")
        self.echo = echo
        self.lines = queue.Queue()
        self.proc = None

    def start(self, timeout=120):
        self.proc = subprocess.Popen(
            [str(EXE)], cwd=BDS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace", bufsize=1)
        threading.Thread(target=self._pump, daemon=True).start()
        self.wait_for(r"Server started\.", timeout)
        return self

    def _pump(self):
        for line in self.proc.stdout:
            line = line.rstrip("\r\n")
            self.log.write(line + "\n")
            self.log.flush()
            if self.echo:
                print(line, flush=True)
            self.lines.put(line)
        self.lines.put(None)

    def send(self, cmd):
        self.log.write(f">>> {cmd}\n")
        self.proc.stdin.write(cmd + "\n")
        self.proc.stdin.flush()

    def wait_for(self, pattern, timeout, collect=None):
        """Block until a line matches pattern. Lines seen meanwhile go to `collect`."""
        rx = re.compile(pattern)
        end = time.time() + timeout
        while time.time() < end:
            try:
                line = self.lines.get(timeout=0.5)
            except queue.Empty:
                continue
            if line is None:
                raise RuntimeError(f"server exited while waiting for /{pattern}/ (see {self.log.name})")
            if collect is not None:
                collect.append(line)
            if rx.search(line):
                return line
        raise TimeoutError(f"timed out after {timeout}s waiting for /{pattern}/ (see {self.log.name})")

    def drain(self, seconds):
        out, end = [], time.time() + seconds
        while time.time() < end:
            try:
                line = self.lines.get(timeout=0.2)
            except queue.Empty:
                continue
            if line is None:
                break
            out.append(line)
        return out

    def stop(self, timeout=60):
        if self.proc and self.proc.poll() is None:
            try:
                self.send("stop")
                self.proc.wait(timeout)
            except Exception:
                self.proc.kill()
        self.log.close()

    def __enter__(self):
        return self.start()

    def __exit__(self, *exc):
        self.stop()


# ---------------------------------------------------------------- world + packs
def write_server_properties():
    path = BDS / "server.properties"
    lines = path.read_text(encoding="utf-8").splitlines()
    seen = set()
    for i, line in enumerate(lines):
        key = line.split("=", 1)[0].strip()
        if key in SERVER_PROPS and not line.lstrip().startswith("#"):
            lines[i] = f"{key}={SERVER_PROPS[key]}"
            seen.add(key)
    lines += [f"{k}={v}" for k, v in SERVER_PROPS.items() if k not in seen]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def ensure_world():
    level = WORLD_DIR / "level.dat"
    if not level.exists():
        print(f"[harness] generating world '{WORLD}' in {BDS}")
        with Server("generate.log"):
            pass
    version, name, root = nbt.read_level_dat(level)
    exp = root.get("experiments", (nbt.COMPOUND, {}))[1]
    if all(exp.get(k, (0, 0))[1] == v for k, v in EXPERIMENTS.items()):
        return
    for k, v in EXPERIMENTS.items():
        exp[k] = (nbt.BYTE, v)
    root["experiments"] = (nbt.COMPOUND, exp)
    nbt.write_level_dat(level, version, name, root)
    print("[harness] enabled Beta APIs experiment in level.dat")


def _manifest(pack_dir):
    m = json.loads(re.sub(r"//[^\n]*", "", (pack_dir / "manifest.json").read_text(encoding="utf-8-sig")))
    return {"pack_id": m["header"]["uuid"], "version": m["header"]["version"]}


def _copy_pack(src, dst):
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("node_modules", ".vscode", "*.bbmodel", "jsconfig.json", "package*.json"))


def install_packs():
    """Copy SA BP/RP and the test BP into the world. SA's BP has no Regolith filters, so packs/BP is the build."""
    import structure
    bp_root, rp_root = WORLD_DIR / "behavior_packs", WORLD_DIR / "resource_packs"
    bp_root.mkdir(exist_ok=True)
    rp_root.mkdir(exist_ok=True)
    for old in list(bp_root.iterdir()) + list(rp_root.iterdir()):
        shutil.rmtree(old)
    _copy_pack(REPO / "packs" / "BP", bp_root / "SimpleArsenal")
    _copy_pack(REPO / "packs" / "RP", rp_root / "SimpleArsenal")
    _copy_pack(TESTS / "gametest_bp", bp_root / "SATests")
    structure.write_arena(bp_root / "SATests" / "structures" / "satest" / "arena.mcstructure")
    bps = [_manifest(bp_root / "SimpleArsenal"), _manifest(bp_root / "SATests")]
    rps = [_manifest(rp_root / "SimpleArsenal")]
    (WORLD_DIR / "world_behavior_packs.json").write_text(json.dumps(bps, indent=2))
    (WORLD_DIR / "world_resource_packs.json").write_text(json.dumps(rps, indent=2))


def setup(fresh=False):
    """fresh=True deletes the world first, so every run starts from the same clean flat world
    (finished GameTest arenas and dropped items otherwise pile up between runs)."""
    write_server_properties()
    if fresh and WORLD_DIR.exists():
        shutil.rmtree(WORLD_DIR)
    ensure_world()
    install_packs()


def use_world_copy(src):
    """Replace the harness world with a copy of `src` (the original is only read)."""
    write_server_properties()
    if WORLD_DIR.exists():
        shutil.rmtree(WORLD_DIR)
    shutil.copytree(src, WORLD_DIR, ignore=shutil.ignore_patterns("LOCK"))
    ensure_world()
    install_packs()


def prepare_world(srv, at=None):
    if at is not None:
        # a real world: keep its own gamerules, just keep the chunks around the spot loaded
        x, _, z = (int(float(v)) for v in at)
        srv.send("tickingarea remove_all")
        srv.send(f"tickingarea add circle {x} 0 {z} 4 satest true")
        srv.drain(8)
        return
    for cmd in ("gamerule domobspawning false", "gamerule dodaylightcycle false", "gamerule doweathercycle false",
                "gamerule sendcommandfeedback true", "time set noon", "weather clear",
                "tickingarea remove_all", "tickingarea add 0 -64 0 143 0 143 satest"):
        srv.send(cmd)
    srv.drain(2)


# ---------------------------------------------------------------- commands
SCRIPT_ERR = re.compile(r"\[Scripting\].*(error|Error|exception|Exception)|\[(ERROR|Error)\]")


def cmd_exec(args):
    setup()
    with Server("exec.log", echo=True) as srv:
        prepare_world(srv)
        for c in args.commands:
            srv.send(c)
            srv.drain(args.wait)


def cmd_test(args):
    setup(fresh=True)
    flt = args.filter or ""
    lines = []
    with Server("test.log") as srv:
        prepare_world(srv)
        srv.drain(3)
        srv.send(f"scriptevent satest:run {flt}".strip())
        try:
            srv.wait_for(r"\[SATEST\] DONE", args.timeout, collect=lines)
        except TimeoutError as e:
            lines.append(f"[SATEST] TIMEOUT {e}")
    results = [l for l in lines if "[SATEST]" in l]
    errors = [l for l in lines if SCRIPT_ERR.search(l) and "[SATEST]" not in l]
    for l in results:
        print(l[l.index("[SATEST]"):])
    if errors:
        print(f"\n{len(errors)} script error line(s) during the run (first 15):")
        for l in errors[:15]:
            print("  " + l)
    failed = any(re.search(r"\[SATEST\] (FAIL|TIMEOUT)", l) for l in results) or not any("DONE" in l for l in results)
    print(f"\nlog: {OUT / 'test.log'}")
    sys.exit(1 if failed else 0)


def _profiles():
    """The profiler writes next to the server or into its AppData folder, depending on version."""
    roots = [BDS, Path(os.environ.get("APPDATA", "")) / "Minecraft Bedrock Server"]
    return [p for r in roots if r.exists() for p in r.rglob("*.cpuprofile")]


def cmd_profile(args):
    import profile_report
    at = args.at
    if args.world:
        if at is None:
            import worldscan
            p = worldscan.nbt.loads(worldscan.read_db(Path(args.world) / "db")[b"~local_player"])[1]
            at = [round(c) for c in p["Pos"][1][1]]
            at[1] -= 1  # Pos is eye height
        use_world_copy(args.world)
        print(f"[harness] profiling a copy of {args.world} at {at}")
    else:
        setup(fresh=True)
    lines = []
    with Server("profile.log") as srv:
        prepare_world(srv, at if args.world else None)
        srv.drain(3)
        where = f" {at[0]} {at[1]} {at[2]}" if at else ""
        srv.send(f"scriptevent satest:load {args.players} {args.scenario}{where}")
        srv.wait_for(r"\[SATEST\] LOAD READY", 60, collect=lines)
        srv.drain(args.warmup)
        before = set(_profiles())
        srv.send("script profiler start")
        srv.drain(1)
        srv.send(f"scriptevent satest:stats begin")
        cpu0, t0 = _cpu_seconds(srv.proc), time.time()
        lines += srv.drain(args.seconds)
        cpu1, t1 = _cpu_seconds(srv.proc), time.time()
        srv.send(f"scriptevent satest:stats end")
        srv.send("script profiler stop")
        lines += srv.drain(5)
        srv.send("scriptevent satest:unload")
        lines += srv.drain(2)
    new = sorted((p for p in _profiles() if p not in before), key=lambda p: p.stat().st_mtime)
    stats = [l[l.index("[SATEST]"):] for l in lines if "[SATEST] STATS" in l]
    for l in stats:
        print(l)
    print(f"[harness] server process CPU: {cpu1 - cpu0:.1f} s over {t1 - t0:.1f} s = {100 * (cpu1 - cpu0) / (t1 - t0):.0f}% of one core "
          f"(everything: scripts, entities, redstone, chunk loading, profiler)")
    if not new:
        print("No .cpuprofile was written. Profiler output lines:")
        for l in lines:
            if "rofil" in l:
                print("  " + l)
        sys.exit(1)
    # one file per script pack: .jsr.<n>.0 in pack-stack order (SA is first, the test pack second)
    tag = f"{args.scenario}-{args.players}p"
    for i, src in enumerate(new):
        dst = OUT / f"profile-{tag}-{'sa' if i == 0 else 'tests'}.cpuprofile"
        shutil.copy(src, dst)
    sa = OUT / f"profile-{tag}-sa.cpuprofile"
    print(f"\nprofiles: {OUT}  (open the .cpuprofile in VS Code or Chrome DevTools > Performance)")
    profile_report.report(sa, top=args.top)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup")
    t = sub.add_parser("test")
    t.add_argument("filter", nargs="?")
    t.add_argument("--timeout", type=int, default=300)
    p = sub.add_parser("profile")
    p.add_argument("--players", type=int, default=8)
    p.add_argument("--scenario", default="mixed", choices=["idle", "hold", "fire", "mixed"])
    p.add_argument("--seconds", type=int, default=20)
    p.add_argument("--warmup", type=int, default=5)
    p.add_argument("--top", type=int, default=25)
    p.add_argument("--world", help="profile a copy of this world folder instead of the flat test world")
    p.add_argument("--at", nargs=3, metavar=("X", "Y", "Z"), help="where the bots spawn (default: the world's local player)")
    e = sub.add_parser("exec")
    e.add_argument("commands", nargs="*")
    e.add_argument("--wait", type=float, default=3)
    args = ap.parse_args()
    {"setup": lambda a: setup(), "test": cmd_test, "profile": cmd_profile, "exec": cmd_exec}[args.cmd](args)


if __name__ == "__main__":
    main()
