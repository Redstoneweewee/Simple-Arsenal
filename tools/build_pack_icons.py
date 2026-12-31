"""Generate Simple Arsenal Remastered pack icons (.pdn + base/premium .png) from a template .pdn.

Reads an existing Paint.NET .pdn (default: v0.6.pdn in the Remastered icon folder), replaces the
version-text layer with crisp Burbank Big Condensed Black text + 10 px black outline, updates the
embedded PDN XML thumbnail, writes <version>.pdn, and composites both <version> base pack.png and
<version> premium pack.png using the exact Paint.NET layer stack and blend modes.

Usage:
    python tools/build_pack_icons.py v0.7
    python tools/build_pack_icons.py v0.7 --out-dir "C:\\...\\icon\\Remastered"
"""
from __future__ import annotations

import argparse
import base64
import gzip
import io
import os
import re
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt

DEFAULT_ICON_DIR = Path(r"C:\Users\leife\Desktop\transfer to laptop 9-17-24\stuffs\stuffs\Simple Arsenal\icon\Remastered")
DEFAULT_TEMPLATE = DEFAULT_ICON_DIR / "v0.6.pdn"
FONT_CANDIDATES = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts" / "burbankbigcondensed_black.otf",
    Path(r"C:\Windows\Fonts\burbankbigcondensed_black.otf"),
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts" / "burbankbigcondensed_bold.otf",
    Path(r"C:\Windows\Fonts\burbankbigcondensed_bold.otf"),
]

# Layer indices in v0.6.pdn (500x500 BGRA):
#  0: black & white background (Normal, 255)
#  1: SAR logo desaturated (Normal, 255)
#  2: vibrant background (Normal, 255)
#  3: SAR logo vibrant (Normal, 255)
#  4: border base (Normal, 144)
#  5: border glow (Additive, 195)
#  6: version text ("v0.6", Normal, 255)
#  7: "[Base Pack]" (Normal, 255)
#  8: "[Premium Pack]" outline/base (Normal, 255)
#  9: "[Premium Pack]" orange fill (Normal, 161)
# 10: "[Premium Pack]" additive glow (Additive, 153)
VERSION_LAYER_INDEX = 6
BASE_STACK = [(0, "normal", 255), (1, "normal", 255), (4, "normal", 144), (5, "additive", 195), (6, "normal", 255), (7, "normal", 255)]
PREMIUM_STACK = [(2, "normal", 255), (3, "normal", 255), (4, "normal", 144), (5, "additive", 195), (6, "normal", 255), (8, "normal", 255), (9, "normal", 161), (10, "additive", 153)]


def find_font() -> Path:
    for p in FONT_CANDIDATES:
        if p.exists():
            return p
    raise FileNotFoundError("Could not find Burbank Big Condensed Black font in Windows Fonts.")


def parse_pdn(path: Path):
    """Parse a PDN3 file into (xml_str, nrbf_bytes, width, height, chunk_size, layers_rgba)."""
    data = path.read_bytes()
    if data[:4] != b"PDN3":
        raise ValueError(f"{path} is not a PDN3 file")
    xml_len = data[4] | (data[5] << 8) | (data[6] << 16)
    xml_str = data[7:7 + xml_len].decode("utf-8")
    m_w = re.search(r'width="(\d+)"', xml_str)
    m_h = re.search(r'height="(\d+)"', xml_str)
    m_l = re.search(r'layers="(\d+)"', xml_str)
    if not (m_w and m_h and m_l):
        raise ValueError("Missing width/height/layers attributes in PDN XML header")
    width, height, n_layers = int(m_w.group(1)), int(m_h.group(1)), int(m_l.group(1))
    nrbf_start = 7 + xml_len

    # Locate EndOfMessage (0x0B) immediately followed by the first MemoryBlock header (fmt 0/1 + big-endian chunkSize)
    blocks_offset = None
    for m in re.finditer(b"\x0b[\x00\x01]", data[nrbf_start:nrbf_start + 50000]):
        off = nrbf_start + m.start() + 1
        cs = struct.unpack(">I", data[off + 1:off + 5])[0]
        if cs in (65536, 131072, 262144, 524288, 1048576):
            cnum, dsz = struct.unpack(">II", data[off + 5:off + 13])
            if cnum == 0 and (data[off] == 1 or data[off + 13:off + 15] == b"\x1f\x8b"):
                blocks_offset = off
                break
    if blocks_offset is None:
        raise ValueError("Could not locate MemoryBlock section in PDN file")

    nrbf_bytes = data[nrbf_start:blocks_offset]
    cur = blocks_offset
    raw_len = width * height * 4
    layers: list[np.ndarray] = []
    chunk_size = 262144
    for _ in range(n_layers):
        fmt = data[cur]
        chunk_size = struct.unpack(">I", data[cur + 1:cur + 5])[0]
        cur += 5
        n_chunks = (raw_len + chunk_size - 1) // chunk_size
        chunks: dict[int, bytes] = {}
        for _ in range(n_chunks):
            cnum, dsz = struct.unpack(">II", data[cur:cur + 8])
            cur += 8
            blob = data[cur:cur + dsz]
            cur += dsz
            chunks[cnum] = gzip.decompress(blob) if fmt == 0 else blob
        raw = b"".join(chunks[i] for i in range(n_chunks))
        bgra = np.frombuffer(raw, dtype=np.uint8).reshape(height, width, 4)
        layers.append(bgra[:, :, [2, 1, 0, 3]].copy())

    if cur != len(data):
        raise ValueError(f"Unexpected trailing bytes in PDN: parsed {cur} of {len(data)}")
    return xml_str, nrbf_bytes, width, height, chunk_size, layers


def write_pdn(out_path: Path, xml_str: str, nrbf_bytes: bytes, chunk_size: int, layers_rgba: list[np.ndarray], thumb_rgba: np.ndarray):
    """Write a valid PDN3 file with updated layer pixels and embedded 256x256 PNG thumbnail."""
    thumb_img = Image.fromarray(thumb_rgba, "RGBA")
    thumb_img.thumbnail((256, 256), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    thumb_img.save(buf, format="PNG", optimize=True)
    thumb_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    updated_xml = re.sub(r'(<thumb\s+png=")[^"]*(")', rf"\g<1>{thumb_b64}\2", xml_str)
    xml_bytes = updated_xml.encode("utf-8")
    xml_len = len(xml_bytes)

    parts = [
        b"PDN3",
        bytes([xml_len & 0xFF, (xml_len >> 8) & 0xFF, (xml_len >> 16) & 0xFF]),
        xml_bytes,
        nrbf_bytes,
    ]
    for rgba in layers_rgba:
        bgra = np.ascontiguousarray(rgba[:, :, [2, 1, 0, 3]]).tobytes()
        parts.append(b"\x00" + struct.pack(">I", chunk_size))
        n_chunks = (len(bgra) + chunk_size - 1) // chunk_size
        for cnum in range(n_chunks):
            chunk_raw = bgra[cnum * chunk_size:(cnum + 1) * chunk_size]
            comp = gzip.compress(chunk_raw, compresslevel=6)
            parts.append(struct.pack(">II", cnum, len(comp)) + comp)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(b"".join(parts))


def render_version_layer(version_text: str, width: int = 500, height: int = 500, font_size: int = 142, outline_px: int = 10, center_y: float = 298.5) -> np.ndarray:
    """Render white Burbank Big Condensed Black text with a smooth 10 px rounded black outline."""
    ss = 4  # 4x supersampling for clean antialiasing
    font = ImageFont.truetype(str(find_font()), font_size * ss)

    mask_img = Image.new("L", (width * ss, height * ss), 0)
    draw = ImageDraw.Draw(mask_img)
    bb = draw.textbbox((0, 0), version_text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = (width * ss - tw) / 2.0 - bb[0]
    ty = center_y * ss - th / 2.0 - bb[1]
    draw.text((tx, ty), version_text, font=font, fill=255)

    fill_alpha = np.array(mask_img, dtype=np.float32) / 255.0
    # Euclidean distance transform on the supersampled glyph mask gives an exact circular 10 px outline
    dist = distance_transform_edt(fill_alpha < 0.5)
    radius = outline_px * ss
    # Smooth 1.5-subpixel outer edge ramp
    outer_alpha = np.clip((radius + 0.75 - dist) / 1.5, 0.0, 1.0)
    outer_alpha = np.maximum(outer_alpha, fill_alpha)

    # Composite white fill over black outline in premultiplied RGBA, then downsample cleanly
    out_hi = np.zeros((height * ss, width * ss, 4), dtype=np.float32)
    # White core contributes RGB = 255 * fill_alpha; black outline contributes RGB = 0
    rgb = np.where(outer_alpha > 1e-6, (255.0 * fill_alpha) / np.maximum(outer_alpha, 1e-6), 0.0)
    out_hi[..., 0] = rgb
    out_hi[..., 1] = rgb
    out_hi[..., 2] = rgb
    out_hi[..., 3] = outer_alpha * 255.0

    img = Image.fromarray(np.clip(np.round(out_hi), 0, 255).astype(np.uint8), "RGBA")
    img = img.resize((width, height), Image.Resampling.LANCZOS)
    return np.array(img, dtype=np.uint8)


def blend_layer(dst: np.ndarray, src: np.ndarray, mode: str, opacity: int) -> np.ndarray:
    sa = (src[..., 3:4].astype(np.float32) * (opacity / 255.0)) / 255.0
    if mode == "additive":
        added = np.minimum(255.0, dst[..., :3].astype(np.float32) + src[..., :3].astype(np.float32))
        out_rgb = dst[..., :3].astype(np.float32) * (1.0 - sa) + added * sa
        res = dst.copy()
        res[..., :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
        return res
    da = dst[..., 3:4].astype(np.float32) / 255.0
    out_a = sa + da * (1.0 - sa)
    out_rgb = (src[..., :3].astype(np.float32) * sa + dst[..., :3].astype(np.float32) * da * (1.0 - sa)) / np.maximum(out_a, 1e-6)
    res = np.zeros_like(dst, dtype=np.uint8)
    res[..., :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    res[..., 3:4] = np.clip(np.round(out_a * 255.0), 0, 255).astype(np.uint8)
    return res


def composite(layers: list[np.ndarray], stack: list[tuple[int, str, int]]) -> np.ndarray:
    out = layers[stack[0][0]].copy()
    for idx, mode, opacity in stack[1:]:
        out = blend_layer(out, layers[idx], mode, opacity)
    return out


def generate_icons(version: str, template: Path = DEFAULT_TEMPLATE, out_dir: Path = DEFAULT_ICON_DIR) -> tuple[Path, Path, Path]:
    version_tag = version if version.startswith("v") else f"v{version}"
    xml_str, nrbf_bytes, w, h, chunk_size, layers = parse_pdn(template)
    layers[VERSION_LAYER_INDEX] = render_version_layer(version_tag, w, h)

    base_rgba = composite(layers, BASE_STACK)
    prem_rgba = composite(layers, PREMIUM_STACK)

    out_dir.mkdir(parents=True, exist_ok=True)
    pdn_path = out_dir / f"{version_tag}.pdn"
    base_png = out_dir / f"{version_tag} base pack.png"
    prem_png = out_dir / f"{version_tag} premium pack.png"

    write_pdn(pdn_path, xml_str, nrbf_bytes, chunk_size, layers, base_rgba)
    Image.fromarray(base_rgba, "RGBA").save(base_png, format="PNG", optimize=True, compress_level=9)
    Image.fromarray(prem_rgba, "RGBA").save(prem_png, format="PNG", optimize=True, compress_level=9)
    return pdn_path, base_png, prem_png


def main():
    ap = argparse.ArgumentParser(description="Generate Simple Arsenal Remastered .pdn and .png pack icons.")
    ap.add_argument("version", help="Version label, e.g. v0.7 or 0.7")
    ap.add_argument("--template", type=Path, default=DEFAULT_TEMPLATE, help="Template .pdn path")
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_ICON_DIR, help="Output directory")
    args = ap.parse_args()

    pdn_path, base_png, prem_png = generate_icons(args.version, args.template, args.out_dir)
    print(f"Generated:\n  {pdn_path} ({pdn_path.stat().st_size:,} bytes)\n  {base_png} ({base_png.stat().st_size:,} bytes)\n  {prem_png} ({prem_png.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
