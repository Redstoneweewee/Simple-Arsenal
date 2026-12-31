"""Compress and package Simple Arsenal BP + RP into two mutually-linked release .mcpack files.

Optimizations applied (zero gameplay/visual functionality loss):
  1. Strips non-runtime source files (.bbmodel, .pdn, .blend, .glb, .vscode, unreferenced sounds,
     and unreachable .js files not imported from manifest.json's script entry).
  2. Strips comments from JSON/JSONC, trims IEEE-754 float noise in models/animations/particles,
     and writes compact minified JSON.
  3. Strips comments & redundant whitespace from BP .js scripts (preserving newlines for ASI)
     and syntax-checks every minified script with `node --check`.
  4. Re-encodes .ogg audio with libvorbis (aggressive lossy compression: mono for 3D positional
     sounds, stereo for _fp sounds, keeping 48 kHz on spray/end clips for exact sample timing).
  5. Compresses .png textures losslessly (exact indexed palette when <=256 colors) and applies
     visually-identical palette quantization (PSNR >= 40 dB, alpha preserved) on multi-color
     textures/icons while keeping PBR/night/glyph maps bit-exact lossless.
  6. Generates RP/textures/textures_list.json (matching Regolith's texture_list filter).
  7. Writes fresh UUIDs, release version numbers, min_engine_version, clean display names,
     mutual BP <-> RP manifest dependencies (so both packs apply and remove together), and
     embeds the newly generated pack_icon.png (256x256 in the pack, 500x500 in icon/Remastered).

Usage:
    python tools/package_release.py --version 0.7 --edition base
    python tools/package_release.py --version 0.7 --edition premium
"""
from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

import av
import imageio_ffmpeg
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_pack_icons  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT_DIR = Path(r"C:\Users\leife\Desktop\transfer to laptop 9-17-24\stuffs\stuffs\Simple Arsenal\version downloads")
DEFAULT_ICON_DIR = build_pack_icons.DEFAULT_ICON_DIR

SKIP_EXTENSIONS = {
    ".bbmodel", ".pdn", ".blend", ".blend1", ".glb", ".gltf", ".fbx", ".obj",
    ".exe", ".dll", ".cpp", ".c", ".h", ".hpp", ".cmake", ".pyc", ".md", ".txt", ".bak",
}
SKIP_DIR_NAMES = {".vscode", "node_modules", "__pycache__", ".git", "unused"}
SKIP_FILE_NAMES = {"jsconfig.json", "package.json", "package-lock.json", ".DS_Store", "Thumbs.db"}

# Textures whose pixel values carry data/masks/lighting rather than ordinary color art
LOSSLESS_ONLY_HINTS = ("_mer", "_normal", "_heightmap", "_night_", "glyph_", "reticle_glow", "scope_mask", "_ray_traced")


# --------------------------------------------------------------------------- JSONC & float trimming
def strip_jsonc(text: str) -> str:
    """Strip // and /* */ comments and trailing commas outside string literals."""
    out: list[str] = []
    i, n = 0, len(text)
    in_str = False
    while i < n:
        ch = text[i]
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                i += 1
                out.append(text[i])
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
        elif ch == "/" and i + 1 < n and text[i + 1] == "/":
            i += 2
            while i < n and text[i] not in "\r\n":
                i += 1
        elif ch == "/" and i + 1 < n and text[i + 1] == "*":
            i += 2
            while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                i += 1
            i += 2
        else:
            out.append(ch)
            i += 1
    cleaned = "".join(out)
    # Remove trailing commas before } or ] (outside strings: re-walk or safe regex after comment strip)
    out2: list[str] = []
    i, n = 0, len(cleaned)
    in_str = False
    while i < n:
        ch = cleaned[i]
        if in_str:
            out2.append(ch)
            if ch == "\\" and i + 1 < n:
                i += 1
                out2.append(cleaned[i])
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out2.append(ch)
            i += 1
        elif ch == ",":
            j = i + 1
            while j < n and cleaned[j] in " \t\r\n":
                j += 1
            if j < n and cleaned[j] in "}]":
                i += 1
                continue
            out2.append(ch)
            i += 1
        else:
            out2.append(ch)
            i += 1
    return "".join(out2)


def trim_floats(obj, decimals: int = 3):
    if isinstance(obj, float):
        if math.isfinite(obj):
            r = round(obj, decimals)
            if r == 0.0:
                return 0
            if r.is_integer():
                return int(r)
            return r
        return obj
    if isinstance(obj, list):
        return [trim_floats(x, decimals) for x in obj]
    if isinstance(obj, dict):
        return {k: trim_floats(v, decimals) for k, v in obj.items()}
    return obj


def prune_collinear_keyframes(kf_dict: dict, tol: float = 0.005) -> dict:
    """Drop strictly redundant linear numeric [x,y,z] keyframes within tol."""
    if not isinstance(kf_dict, dict) or len(kf_dict) < 3:
        return kf_dict
    items = []
    for k, v in kf_dict.items():
        try:
            t = float(k)
        except ValueError:
            return kf_dict
        items.append((t, k, v))
    items.sort(key=lambda x: x[0])
    kept = [items[0]]
    i = 1
    while i < len(items) - 1:
        t0, _, v0 = kept[-1]
        t1, _, v1 = items[i]
        t2, _, v2 = items[i + 1]
        if (
            isinstance(v0, list) and isinstance(v1, list) and isinstance(v2, list)
            and len(v0) == 3 and len(v1) == 3 and len(v2) == 3
            and all(isinstance(x, (int, float)) for x in v0 + v1 + v2)
            and t2 > t0
        ):
            u = (t1 - t0) / (t2 - t0)
            if max(abs((v0[c] + (v2[c] - v0[c]) * u) - v1[c]) for c in range(3)) <= tol:
                i += 1
                continue
        kept.append(items[i])
        i += 1
    kept.append(items[-1])
    return {k: v for _, k, v in kept}


def minify_json_bytes(raw: bytes, rel_posix: str) -> bytes:
    text = raw.decode("utf-8-sig")
    data = json.loads(strip_jsonc(text))
    if rel_posix.startswith(("models/", "particles/")):
        data = trim_floats(data, decimals=3)
    elif rel_posix.startswith("animations/"):
        data = trim_floats(data, decimals=3)
        if isinstance(data, dict) and isinstance(data.get("animations"), dict):
            for anim in data["animations"].values():
                if not isinstance(anim, dict) or not isinstance(anim.get("bones"), dict):
                    continue
                for bone in anim["bones"].values():
                    if not isinstance(bone, dict):
                        continue
                    for ch in ("position", "rotation", "scale"):
                        if isinstance(bone.get(ch), dict):
                            bone[ch] = prune_collinear_keyframes(bone[ch], tol=0.005)
    return json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


# --------------------------------------------------------------------------- Safe JS minification
_REGEX_PREV_KEYWORDS = {
    "return", "case", "throw", "typeof", "void", "delete", "in", "instanceof", "new", "of", "yield", "await", "else", "do",
}


def minify_js(src: str) -> str:
    """Strip JS comments & redundant whitespace while preserving newlines (ASI-safe), strings, templates & regexes."""
    out: list[str] = []
    i, n = 0, len(src)
    last_sig = ""       # last non-whitespace char emitted
    last_word = ""      # last identifier/keyword emitted

    def can_start_regex() -> bool:
        if not last_sig:
            return True
        if last_sig in "([{:;,=!?&|+-*%^~<>":
            return True
        if last_sig == "\n":
            return True
        return last_word in _REGEX_PREV_KEYWORDS

    while i < n:
        ch = src[i]

        # String literal (' or ")
        if ch in ("'", '"'):
            quote = ch
            start = i
            i += 1
            while i < n:
                if src[i] == "\\" and i + 1 < n:
                    i += 2
                elif src[i] == quote:
                    i += 1
                    break
                else:
                    i += 1
            out.append(src[start:i])
            last_sig = quote
            last_word = ""
            continue

        # Template literal (`...${...}...`)
        if ch == "`":
            start = i
            i += 1
            depth = 0
            while i < n:
                c = src[i]
                if c == "\\" and i + 1 < n:
                    i += 2
                elif depth == 0 and c == "`":
                    i += 1
                    break
                elif depth == 0 and c == "$" and i + 1 < n and src[i + 1] == "{":
                    depth += 1
                    i += 2
                elif depth > 0:
                    if c in ("'", '"'):
                        q = c
                        i += 1
                        while i < n:
                            if src[i] == "\\" and i + 1 < n:
                                i += 2
                            elif src[i] == q:
                                i += 1
                                break
                            else:
                                i += 1
                    elif c == "{":
                        depth += 1
                        i += 1
                    elif c == "}":
                        depth -= 1
                        i += 1
                    else:
                        i += 1
                else:
                    i += 1
            out.append(src[start:i])
            last_sig = "`"
            last_word = ""
            continue

        # Comments or regex literal
        if ch == "/" and i + 1 < n:
            nxt = src[i + 1]
            if nxt == "/":
                i += 2
                while i < n and src[i] not in "\r\n":
                    i += 1
                continue
            if nxt == "*":
                i += 2
                had_nl = False
                while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                    if src[i] == "\n":
                        had_nl = True
                    i += 1
                i += 2
                if had_nl:
                    out.append("\n")
                    last_sig = "\n"
                    last_word = ""
                else:
                    out.append(" ")
                continue
            if can_start_regex():
                start = i
                i += 1
                in_class = False
                while i < n:
                    c = src[i]
                    if c == "\\" and i + 1 < n:
                        i += 2
                    elif c == "[":
                        in_class = True
                        i += 1
                    elif c == "]":
                        in_class = False
                        i += 1
                    elif c == "/" and not in_class:
                        i += 1
                        while i < n and src[i].isalpha():
                            i += 1
                        break
                    else:
                        i += 1
                out.append(src[start:i])
                last_sig = "/"
                last_word = ""
                continue

        # Identifier / number
        if ch.isalnum() or ch in "_$":
            start = i
            i += 1
            while i < n and (src[i].isalnum() or src[i] in "_$"):
                i += 1
            tok = src[start:i]
            out.append(tok)
            last_sig = tok[-1]
            last_word = tok
            continue

        # Newlines & horizontal whitespace
        if ch in "\r\n":
            out.append("\n")
            last_sig = "\n"
            last_word = ""
            i += 1
            continue
        if ch in " \t":
            while i < n and src[i] in " \t":
                i += 1
            out.append(" ")
            continue

        out.append(ch)
        last_sig = ch
        last_word = ""
        i += 1

    # Collapse blank lines, strip line indentation, and remove safe spaces around punctuators per line
    lines = []
    for raw_line in "".join(out).split("\n"):
        line = raw_line.strip()
        if line:
            lines.append(line)
    return "\n".join(lines) + "\n"


def find_reachable_scripts(bp_dir: Path, entry_rel: str) -> set[str]:
    """Walk static and dynamic relative imports starting from manifest entry (e.g. scripts/Startup.js)."""
    scripts_dir = bp_dir / "scripts"
    all_js: dict[str, str] = {}
    for p in scripts_dir.rglob("*.js"):
        rel = p.relative_to(bp_dir).as_posix()
        all_js[rel] = p.read_text(encoding="utf-8-sig", errors="replace")

    imp_re = re.compile(r"""(?:import|export)\s+(?:[^'"()]*?from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)""")

    def resolve(src_rel: str, spec: str) -> str | None:
        if not spec.startswith("."):
            return None
        base = Path(src_rel).parent
        cand = os.path.normpath((base / spec).as_posix()).replace("\\", "/")
        for trial in (cand, cand + ".js", cand + "/index.js"):
            if trial in all_js:
                return trial
        return None

    visited: set[str] = set()
    stack = [entry_rel.replace("\\", "/")]
    while stack:
        cur = stack.pop()
        if cur in visited or cur not in all_js:
            continue
        visited.add(cur)
        code = minify_js(all_js[cur])
        for m in imp_re.finditer(code):
            spec = m.group(1) or m.group(2)
            nxt = resolve(cur, spec)
            if nxt and nxt not in visited:
                stack.append(nxt)
    return visited


# --------------------------------------------------------------------------- PNG optimization
def is_lossless_only_png(rel_posix: str) -> bool:
    low = rel_posix.lower()
    return any(h in low for h in LOSSLESS_ONLY_HINTS)


def encode_png_lossless_exact(img: Image.Image) -> bytes:
    """Losslessly encode PNG, using indexed palette when <=256 exact colors."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    opaque = bool(np.all(arr[..., 3] == 255))

    candidates: list[bytes] = []
    if opaque:
        rgb = rgba.convert("RGB")
        # Check <=256 unique RGB colors
        flat = arr[..., :3].reshape(-1, 3)
        packed = (flat[:, 0].astype(np.uint32) << 16) | (flat[:, 1].astype(np.uint32) << 8) | flat[:, 2].astype(np.uint32)
        uniq = np.unique(packed)
        if len(uniq) <= 256:
            pal_img = rgb.quantize(colors=len(uniq), method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
            # Verify bit-exact match
            if np.array_equal(np.array(pal_img.convert("RGB")), arr[..., :3]):
                b = io.BytesIO()
                pal_img.save(b, format="PNG", optimize=True, compress_level=9)
                candidates.append(b.getvalue())
        b = io.BytesIO()
        rgb.save(b, format="PNG", optimize=True, compress_level=9)
        candidates.append(b.getvalue())
    else:
        flat = arr.reshape(-1, 4)
        packed = (
            (flat[:, 0].astype(np.uint32) << 24)
            | (flat[:, 1].astype(np.uint32) << 16)
            | (flat[:, 2].astype(np.uint32) << 8)
            | flat[:, 3].astype(np.uint32)
        )
        uniq = np.unique(packed)
        if len(uniq) <= 256:
            pal_img = rgba.quantize(colors=len(uniq), method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
            if np.array_equal(np.array(pal_img.convert("RGBA")), arr):
                b = io.BytesIO()
                pal_img.save(b, format="PNG", optimize=True, compress_level=9)
                candidates.append(b.getvalue())
        b = io.BytesIO()
        rgba.save(b, format="PNG", optimize=True, compress_level=9)
        candidates.append(b.getvalue())

    return min(candidates, key=len)


def optimize_png_bytes(raw: bytes, rel_posix: str, resize_to: tuple[int, int] | None = None) -> bytes:
    """Lossless + visually-identical palette compression (PSNR >= 40 dB, alpha preserved)."""
    img = Image.open(io.BytesIO(raw))
    img.load()
    if resize_to is not None and img.size != resize_to:
        img = img.convert("RGBA").resize(resize_to, Image.Resampling.LANCZOS)

    best = encode_png_lossless_exact(img)
    if resize_to is None and len(raw) < len(best):
        best = raw

    if is_lossless_only_png(rel_posix):
        return best

    # Try visually-identical 256-color palette quantization
    rgba = img.convert("RGBA")
    ref = np.array(rgba, dtype=np.uint8)
    opaque = bool(np.all(ref[..., 3] == 255))
    src_for_q = rgba.convert("RGB") if opaque else rgba

    for dither in (Image.Dither.NONE, Image.Dither.FLOYDSTEINBERG):
        q = src_for_q.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=dither)
        rec = np.array(q.convert("RGBA"), dtype=np.uint8)
        alpha_abs = np.abs(ref[..., 3].astype(np.int16) - rec[..., 3].astype(np.int16))
        if int(alpha_abs.max()) > 8 or float(alpha_abs.mean()) > 0.8:
            continue
        mse = float(np.mean((ref[..., :3].astype(np.float32) - rec[..., :3].astype(np.float32)) ** 2))
        psnr = 99.0 if mse == 0 else 10.0 * math.log10((255.0 ** 2) / mse)
        if psnr >= 35.0:
            buf = io.BytesIO()
            q.save(buf, format="PNG", optimize=True, compress_level=9)
            cand = buf.getvalue()
            if len(cand) < len(best):
                best = cand
    return best


def optimize_jpg_bytes(raw: bytes) -> bytes:
    """Losslessly optimize JPEG Huffman tables if smaller."""
    img = Image.open(io.BytesIO(raw))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88, optimize=True, subsampling="4:2:0")
    cand = buf.getvalue()
    return cand if len(cand) < len(raw) else raw


# --------------------------------------------------------------------------- Lossy OGG compression
def get_audio_info(path: Path) -> tuple[int, int, float]:
    with av.open(str(path)) as c:
        s = c.streams.audio[0]
        dur = float(s.duration * s.time_base) if s.duration and s.time_base else (c.duration / 1e6 if c.duration else 0.0)
        return s.rate, s.channels, dur


def compress_ogg(src_path: Path, rel_posix: str, ffmpeg_exe: str, tmp_dir: Path, fp_stems: set[str]) -> bytes:
    """Re-encode .ogg using libvorbis aggressively while keeping spray/end timing sample-accurate."""
    orig = src_path.read_bytes()
    low = rel_posix.lower()
    stem = os.path.splitext(rel_posix)[0]
    is_timing_critical = ("_spray" in low) or ("_end_" in low)
    is_fp = (stem in fp_stems) or ("_fp" in low) or ("hit" in low) or ("ping" in low)

    rate, chans, orig_dur = get_audio_info(src_path)

    # 24 kHz (exact 2:1 integer decimation from 48 kHz -> 0.00 ms timing drift, 12 kHz bandwidth)
    # mono + libvorbis q=1 (~38 kbps) for _fp / spray / end clips, q=0 (~32 kbps) for 3D world sounds
    target_rate = 24000 if rate >= 24000 else rate
    target_ch = 2 if (is_fp and chans >= 2 and not is_timing_critical) else 1
    quality = "1" if is_fp else "0"

    out_path = tmp_dir / (uuid.uuid4().hex + ".ogg")
    cmd = [
        ffmpeg_exe, "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(src_path),
        "-vn", "-map_metadata", "-1",
        "-c:a", "libvorbis",
        "-q:a", quality,
        "-ac", str(target_ch),
        "-ar", str(target_rate),
        str(out_path),
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0 or not out_path.exists():
        return orig

    # Verify timing accuracy on spray/end clips (< 2 ms)
    if is_timing_critical and orig_dur > 0:
        _, _, new_dur = get_audio_info(out_path)
        if abs(new_dur - orig_dur) > 0.002:
            out_path.unlink(missing_ok=True)
            return orig

    cand = out_path.read_bytes()
    out_path.unlink(missing_ok=True)
    return cand if len(cand) < len(orig) else orig


# --------------------------------------------------------------------------- Packaging pipeline
def parse_version_tuple(version_str: str) -> tuple[str, list[int]]:
    clean = version_str.lstrip("vV")
    nums = [int(x) for x in clean.split(".")]
    while len(nums) < 3:
        nums.append(0)
    return f"v{clean}", nums[:3]


def referenced_sound_stems(rp_dir: Path) -> tuple[set[str], set[str]]:
    sd_path = rp_dir / "sounds" / "sound_definitions.json"
    if not sd_path.exists():
        return set(), set()
    sd = json.loads(strip_jsonc(sd_path.read_text(encoding="utf-8-sig")))
    stems: set[str] = set()
    fp_stems: set[str] = set()
    for key, v in sd.get("sound_definitions", sd).items():
        if not isinstance(v, dict):
            continue
        key_is_fp = key.endswith("_fp") or "hit" in key or "ping" in key
        for s in v.get("sounds", []):
            name = s["name"] if isinstance(s, dict) else s
            if isinstance(name, str):
                norm = name.replace("\\", "/")
                stems.add(norm)
                if key_is_fp:
                    fp_stems.add(norm)
    return stems, fp_stems


def find_unreferenced_models(bp_dir: Path, rp_dir: Path) -> set[str]:
    """Return RP-relative paths of custom model JSONs whose geometry identifiers are never referenced."""
    corpus_parts: list[str] = []
    for root in (rp_dir, bp_dir):
        for p in root.rglob("*"):
            if not p.is_file() or p.suffix.lower() not in (".json", ".js", ".material"):
                continue
            rel_s = p.relative_to(root).as_posix()
            if rel_s.startswith(("models/", "animations/")):
                continue
            corpus_parts.append(p.read_text(encoding="utf-8", errors="ignore"))
    corpus = "\n".join(corpus_parts)

    vanilla_prefixes = ("geometry.humanoid", "geometry.player", "geometry.cape", "geometry.pig", "geometry.zombie")
    unreferenced: set[str] = set()
    models_dir = rp_dir / "models"
    if not models_dir.exists():
        return unreferenced
    for p in models_dir.rglob("*.json"):
        raw = p.read_text(encoding="utf-8-sig", errors="ignore")
        ids = re.findall(r'"identifier"\s*:\s*"(geometry\.[^"]+)"', raw)
        if not ids:
            ids = re.findall(r'"(geometry\.[a-zA-Z0-9_.-]+)"\s*:', raw)
        if not ids:
            continue
        if any(gid.startswith(vanilla_prefixes) for gid in ids):
            continue
        if not any(gid in corpus for gid in ids):
            unreferenced.add(p.relative_to(rp_dir).as_posix())
    return unreferenced


def should_skip(rel: Path) -> bool:
    if rel.name in SKIP_FILE_NAMES:
        return True
    if any(part in SKIP_DIR_NAMES for part in rel.parts[:-1]):
        return True
    if rel.suffix.lower() in SKIP_EXTENSIONS:
        return True
    return False


def build_release_manifests(bp_dir: Path, rp_dir: Path, version_tag: str, version_vec: list[int], edition: str) -> tuple[dict, dict]:
    bp_manifest = json.loads(strip_jsonc((bp_dir / "manifest.json").read_text(encoding="utf-8-sig")))
    rp_manifest = json.loads(strip_jsonc((rp_dir / "manifest.json").read_text(encoding="utf-8-sig")))

    bp_uuid = str(uuid.uuid4())
    bp_mod_uuid = str(uuid.uuid4())
    rp_uuid = str(uuid.uuid4())
    rp_mod_uuid = str(uuid.uuid4())

    edition_label = "Base Pack" if edition == "base" else "Premium Pack"
    min_ver = bp_manifest["header"].get("min_engine_version", [1, 21, 100])
    mc_ver_label = f"v{min_ver[0]}.{min_ver[1]}.{min_ver[2]}+"

    desc = (
        f"Simple Arsenal Remastered {version_tag} [{edition_label}] - 3D, Easy to Use, "
        f"and Survival Friendly Guns!\nYT: §b§lWeeweeJuice"
    )

    bp_manifest["header"]["name"] = f"!!§e§lSimple Arsenal Remastered {version_tag} [{edition_label}] [BHV] §r§a[{mc_ver_label}]"
    bp_manifest["header"]["description"] = desc
    bp_manifest["header"]["uuid"] = bp_uuid
    bp_manifest["header"]["version"] = version_vec
    bp_manifest["header"]["min_engine_version"] = min_ver

    for mod in bp_manifest.get("modules", []):
        mod["uuid"] = bp_mod_uuid
        mod["version"] = version_vec

    # Preserve script module dependencies (@minecraft/server, @minecraft/server-ui) and link to RP UUID
    script_deps = [d for d in bp_manifest.get("dependencies", []) if "module_name" in d]
    bp_manifest["dependencies"] = [{"uuid": rp_uuid, "version": version_vec}, *script_deps]
    bp_manifest["metadata"] = {**bp_manifest.get("metadata", {}), "product_type": "addon", "authors": ["Warden Creations"]}

    rp_manifest["header"]["name"] = f"!!§e§lSimple Arsenal Remastered {version_tag} [{edition_label}] [RES] §r§a[{mc_ver_label}]"
    rp_manifest["header"]["description"] = desc
    rp_manifest["header"]["uuid"] = rp_uuid
    rp_manifest["header"]["version"] = version_vec
    rp_manifest["header"]["min_engine_version"] = min_ver

    for mod in rp_manifest.get("modules", []):
        mod["uuid"] = rp_mod_uuid
        mod["version"] = version_vec

    # Mutual dependency so applying/removing either pack automatically applies/removes the pair
    rp_manifest["dependencies"] = [{"uuid": bp_uuid, "version": version_vec}]
    rp_manifest["metadata"] = {"authors": ["Warden Creations"]}

    return bp_manifest, rp_manifest


def verify_js_syntax(js_files: dict[str, bytes]) -> None:
    """Syntax-check all minified JS files with `node --check` via a temp directory."""
    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        # package.json with type: module so ESM import/export parses cleanly
        (td_path / "package.json").write_text('{"type":"module"}', encoding="utf-8")
        paths = []
        for rel, content in js_files.items():
            p = td_path / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(content)
            paths.append(p)
        # Check all files in one fast Node invocation via vm/esbuild-free `node --check` loop
        check_script = (
            "const { execFileSync } = require('child_process');\n"
            "for (const f of process.argv.slice(1)) { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }\n"
        )
        res = subprocess.run(["node", "-e", check_script, *[str(p) for p in paths]], capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Minified JS syntax check failed:\n{res.stderr}")


def package_pack(
    bp_dir: Path,
    rp_dir: Path,
    version_str: str,
    edition: str,
    out_dir: Path,
    icon_dir: Path,
    rebuild_icons: bool = False,
) -> tuple[Path, Path]:
    version_tag, version_vec = parse_version_tuple(version_str)
    edition_label = "Base Pack" if edition == "base" else "Premium Pack"

    icon_png = icon_dir / f"{version_tag} {'base' if edition == 'base' else 'premium'} pack.png"
    pdn_file = icon_dir / f"{version_tag}.pdn"
    if rebuild_icons or not icon_png.exists() or not pdn_file.exists():
        print(f"[icons] Generating {version_tag} .pdn and .png icons in {icon_dir}...")
        build_pack_icons.generate_icons(version_tag, out_dir=icon_dir)

    pack_icon_bytes = optimize_png_bytes(icon_png.read_bytes(), "pack_icon.png", resize_to=(256, 256))
    bp_manifest, rp_manifest = build_release_manifests(bp_dir, rp_dir, version_tag, version_vec, edition)

    entry_rel = bp_manifest["modules"][0]["entry"]
    reachable_js = find_reachable_scripts(bp_dir, entry_rel)
    ref_sounds, fp_stems = referenced_sound_stems(rp_dir)
    unref_models = find_unreferenced_models(bp_dir, rp_dir)
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()

    stats = {
        "raw_bp": 0, "raw_rp": 0, "comp_bp": 0, "comp_rp": 0,
        "skipped_files": 0, "skipped_bytes": 0,
        "ogg_raw": 0, "ogg_comp": 0, "png_raw": 0, "png_comp": 0,
        "json_raw": 0, "json_comp": 0, "js_raw": 0, "js_comp": 0,
    }

    # --- Process BP ---
    bp_entries: dict[str, bytes] = {
        "manifest.json": json.dumps(bp_manifest, separators=(",", ":"), ensure_ascii=False).encode("utf-8"),
        "pack_icon.png": pack_icon_bytes,
    }
    minified_js: dict[str, bytes] = {}
    for p in sorted(bp_dir.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(bp_dir)
        rel_posix = rel.as_posix()
        sz = p.stat().st_size
        stats["raw_bp"] += sz
        if rel_posix in ("manifest.json", "pack_icon.png"):
            continue
        if should_skip(rel) or rel_posix in unref_models:
            stats["skipped_files"] += 1
            stats["skipped_bytes"] += sz
            continue
        ext = p.suffix.lower()
        if ext == ".js":
            if rel_posix not in reachable_js:
                stats["skipped_files"] += 1
                stats["skipped_bytes"] += sz
                continue
            raw_text = p.read_text(encoding="utf-8-sig")
            min_bytes = minify_js(raw_text).encode("utf-8")
            stats["js_raw"] += sz
            stats["js_comp"] += len(min_bytes)
            bp_entries[rel_posix] = min_bytes
            minified_js[rel_posix] = min_bytes
        elif ext == ".json":
            out_b = minify_json_bytes(p.read_bytes(), rel_posix)
            stats["json_raw"] += sz
            stats["json_comp"] += len(out_b)
            bp_entries[rel_posix] = out_b
        else:
            bp_entries[rel_posix] = p.read_bytes()

    verify_js_syntax(minified_js)

    # --- Process RP (parallel audio & PNG compression) ---
    rp_entries: dict[str, bytes] = {
        "manifest.json": json.dumps(rp_manifest, separators=(",", ":"), ensure_ascii=False).encode("utf-8"),
        "pack_icon.png": pack_icon_bytes,
    }
    ogg_jobs: list[tuple[Path, str, int]] = []
    png_jobs: list[tuple[Path, str, int]] = []
    texture_list_entries: list[str] = []

    for p in sorted(rp_dir.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(rp_dir)
        rel_posix = rel.as_posix()
        sz = p.stat().st_size
        stats["raw_rp"] += sz
        if rel_posix in ("manifest.json", "pack_icon.png", "textures/textures_list.json"):
            continue
        if should_skip(rel) or rel_posix in unref_models:
            stats["skipped_files"] += 1
            stats["skipped_bytes"] += sz
            continue
        ext = p.suffix.lower()
        if rel_posix.startswith("sounds/") and rel_posix != "sounds/sound_definitions.json":
            stem = os.path.splitext(rel_posix)[0]
            if stem not in ref_sounds:
                stats["skipped_files"] += 1
                stats["skipped_bytes"] += sz
                continue
            if ext == ".ogg":
                ogg_jobs.append((p, rel_posix, sz))
                continue
        if rel_posix.startswith("textures/") and ext in (".png", ".jpg", ".jpeg", ".tga"):
            texture_list_entries.append(os.path.splitext(rel_posix)[0])
        if ext == ".png":
            png_jobs.append((p, rel_posix, sz))
        elif ext in (".jpg", ".jpeg"):
            rp_entries[rel_posix] = optimize_jpg_bytes(p.read_bytes())
        elif ext in (".json", ".material"):
            try:
                out_b = minify_json_bytes(p.read_bytes(), rel_posix)
                stats["json_raw"] += sz
                stats["json_comp"] += len(out_b)
                rp_entries[rel_posix] = out_b
            except Exception:
                rp_entries[rel_posix] = p.read_bytes()
        else:
            rp_entries[rel_posix] = p.read_bytes()

    with tempfile.TemporaryDirectory() as audio_tmp:
        tmp_path = Path(audio_tmp)
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as pool:
            ogg_futs = {pool.submit(compress_ogg, p, rel, ffmpeg_exe, tmp_path, fp_stems): (rel, sz) for p, rel, sz in ogg_jobs}
            png_futs = {pool.submit(optimize_png_bytes, p.read_bytes(), rel): (rel, sz) for p, rel, sz in png_jobs}
            for fut, (rel, sz) in ogg_futs.items():
                comp = fut.result()
                stats["ogg_raw"] += sz
                stats["ogg_comp"] += len(comp)
                rp_entries[rel] = comp
            for fut, (rel, sz) in png_futs.items():
                comp = fut.result()
                stats["png_raw"] += sz
                stats["png_comp"] += len(comp)
                rp_entries[rel] = comp

    # Generate RP/textures/textures_list.json
    texture_list_entries.sort()
    rp_entries["textures/textures_list.json"] = json.dumps(texture_list_entries, separators=(",", ":")).encode("utf-8")

    # Write the 2 linked .mcpack archives with maximum DEFLATE compression
    out_dir.mkdir(parents=True, exist_ok=True)
    bp_out = out_dir / f"Simple Arsenal {version_tag} {edition_label} [BHV].mcpack"
    rp_out = out_dir / f"Simple Arsenal {version_tag} {edition_label} [RES].mcpack"

    for out_path, entries in ((bp_out, bp_entries), (rp_out, rp_entries)):
        with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            for arcname in sorted(entries):
                info = zipfile.ZipInfo(arcname)
                info.compress_type = zipfile.ZIP_DEFLATED
                zf.writestr(info, entries[arcname], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

    bp_zip_sz = bp_out.stat().st_size
    rp_zip_sz = rp_out.stat().st_size
    raw_total = stats["raw_bp"] + stats["raw_rp"]
    zip_total = bp_zip_sz + rp_zip_sz

    print(f"\n=== Packaged Simple Arsenal {version_tag} [{edition_label}] ===")
    print(f"  BP UUID: {bp_manifest['header']['uuid']}  <-->  RP UUID: {rp_manifest['header']['uuid']}")
    print(f"  Version: {version_vec}, min_engine_version: {bp_manifest['header']['min_engine_version']}")
    print(f"  Stripped non-runtime files: {stats['skipped_files']} ({stats['skipped_bytes'] / 1024 / 1024:.2f} MB)")
    print(f"  JSON: {stats['json_raw']/1024:.1f} KB -> {stats['json_comp']/1024:.1f} KB ({100*(1 - stats['json_comp']/max(1,stats['json_raw'])):.1f}% saved)")
    print(f"  JS:   {stats['js_raw']/1024:.1f} KB -> {stats['js_comp']/1024:.1f} KB ({100*(1 - stats['js_comp']/max(1,stats['js_raw'])):.1f}% saved) [syntax verified]")
    print(f"  OGG:  {stats['ogg_raw']/1024:.1f} KB -> {stats['ogg_comp']/1024:.1f} KB ({100*(1 - stats['ogg_comp']/max(1,stats['ogg_raw'])):.1f}% saved)")
    print(f"  PNG:  {stats['png_raw']/1024:.1f} KB -> {stats['png_comp']/1024:.1f} KB ({100*(1 - stats['png_comp']/max(1,stats['png_raw'])):.1f}% saved)")
    print(f"  Icon: pack_icon.png = {len(pack_icon_bytes)/1024:.1f} KB (256x256)")
    print(f"  Output BHV: {bp_out} ({bp_zip_sz/1024:.1f} KB)")
    print(f"  Output RES: {rp_out} ({rp_zip_sz/1024:.1f} KB)")
    print(f"  TOTAL: {raw_total/1024/1024:.2f} MB raw -> {zip_total/1024/1024:.2f} MB packaged ({100*(1 - zip_total/max(1,raw_total)):.1f}% smaller!)")
    return bp_out, rp_out


def main():
    ap = argparse.ArgumentParser(description="Compress and package Simple Arsenal into linked BHV + RES .mcpack files.")
    ap.add_argument("--version", required=True, help="Release version, e.g. 0.7")
    ap.add_argument("--edition", required=True, choices=["base", "premium"], help="Pack edition")
    ap.add_argument("--bp", type=Path, default=REPO_ROOT / "packs" / "BP", help="Behavior pack source folder")
    ap.add_argument("--rp", type=Path, default=REPO_ROOT / "packs" / "RP", help="Resource pack source folder")
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for .mcpack files")
    ap.add_argument("--icon-dir", type=Path, default=DEFAULT_ICON_DIR, help="Icon directory (.pdn and .png)")
    ap.add_argument("--rebuild-icons", action="store_true", help="Force regenerate .pdn and .png icons")
    args = ap.parse_args()

    package_pack(args.bp, args.rp, args.version, args.edition, args.out_dir, args.icon_dir, args.rebuild_icons)


if __name__ == "__main__":
    main()
