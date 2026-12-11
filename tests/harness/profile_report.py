"""Summarize a .cpuprofile (Chrome/V8 format, as written by `/script profiler`)."""
import json
import sys
from collections import defaultdict
from pathlib import Path

IDLE_GAP_US = 5000  # gaps this long between profiler events are idle time between ticks


def _load(path):
    prof = json.loads(Path(path).read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in prof["nodes"]}
    parent = {c: n["id"] for n in prof["nodes"] for c in n.get("children", [])}
    self_us = defaultdict(float)
    samples, deltas = prof.get("samples", []), prof.get("timeDeltas", [])
    idle_us = 0.0
    if samples and deltas:
        # Minecraft's profiler records an event per call, not periodic samples: the interval
        # timeDeltas[i] belongs to samples[i-1] (the stack that was active until event i).
        # The long gap after the last call of a tick is the server waiting for the next tick.
        for i in range(1, len(samples)):
            dt = deltas[i]
            if dt >= IDLE_GAP_US:
                idle_us += dt
            else:
                self_us[samples[i - 1]] += max(dt, 0)
    else:
        span = prof.get("endTime", 0) - prof.get("startTime", 0)
        hits = sum(n.get("hitCount", 0) for n in nodes.values()) or 1
        for nid, n in nodes.items():
            self_us[nid] = n.get("hitCount", 0) * span / hits
    return prof, nodes, parent, self_us, idle_us


def _label(cf):
    url = cf.get("url") or ""
    short = url.replace("\\", "/").split("/scripts/")[-1] if url else "(native)"
    return f'{cf.get("functionName") or "(anonymous)"}  {short}:{cf.get("lineNumber", -1) + 1}', short


def _pack(short_url):
    return "(native/engine)" if short_url == "(native)" else short_url


def report(path, seconds=None, top=25, out=sys.stdout):
    prof, nodes, parent, self_us, idle_us = _load(path)
    span_us = (prof.get("endTime", 0) - prof.get("startTime", 0)) or sum(self_us.values())
    wall_s = seconds or span_us / 1e6
    idle_names = {"(idle)", "(program)", "(garbage collector)", "(root)"}

    by_fn, by_file = defaultdict(float), defaultdict(float)
    total_cpu = 0.0
    incl = defaultdict(float)
    for nid, us in self_us.items():
        cf = nodes[nid]["callFrame"]
        if cf.get("functionName") in idle_names and not cf.get("url"):
            continue
        total_cpu += us
        label, short = _label(cf)
        by_fn[label] += us
        by_file[_pack(short)] += us
        # inclusive time: walk up, counting each function label once per sample stack
        seen, cur = set(), nid
        while cur is not None:
            lab, _ = _label(nodes[cur]["callFrame"])
            if lab not in seen:
                incl[lab] += us
                seen.add(lab)
            cur = parent.get(cur)

    ms = lambda us: us / 1000
    w = out.write
    ticks = wall_s * 20
    w(f"\n=== {Path(path).name}\n=== Script CPU: {ms(total_cpu):.0f} ms over {wall_s:.1f} s "
      f"= {ms(total_cpu) / ticks:.2f} ms per tick (whole server budget: 50 ms/tick); idle excluded: {ms(idle_us):.0f} ms\n")
    w("\n--- by file (self time) ---\n")
    for f, us in sorted(by_file.items(), key=lambda kv: -kv[1])[:15]:
        w(f"{ms(us):9.1f} ms {100 * us / total_cpu:5.1f}%  {f}\n")
    w(f"\n--- top {top} functions by self time ---\n")
    for f, us in sorted(by_fn.items(), key=lambda kv: -kv[1])[:top]:
        w(f"{ms(us):9.1f} ms {100 * us / total_cpu:5.1f}%  {f}\n")
    w(f"\n--- top {top} functions by inclusive time ---\n")
    skip = {"(root)"}
    for f, us in sorted(((k, v) for k, v in incl.items() if k.split()[0] not in skip), key=lambda kv: -kv[1])[:top]:
        w(f"{ms(us):9.1f} ms {100 * us / total_cpu:5.1f}%  {f}\n")


if __name__ == "__main__":
    report(sys.argv[1], top=int(sys.argv[2]) if len(sys.argv) > 2 else 25)
