#!/usr/bin/env python3
"""Build a self-contained Chromium extension ZIP using only Python stdlib."""
from __future__ import annotations
import argparse
import json
import math
import struct
import zlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parent

def png_chunk(kind: bytes, data: bytes) -> bytes:
    body = kind + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)

def make_icon(size: int) -> bytes:
    # Brand palette: forest green tile with a lime V and a small coral accent.
    rows = []
    cx, cy = size / 2, size / 2
    scale = size / 128
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            # Rounded-square background with transparent corners.
            radius = 23 * scale
            dx = max(abs(x - cx) - (cx - radius), 0)
            dy = max(abs(y - cy) - (cy - radius), 0)
            inside = dx * dx + dy * dy <= radius * radius or (abs(x-cx) <= cx-radius or abs(y-cy) <= cy-radius)
            if not inside:
                row.extend((0, 0, 0, 0))
                continue
            color = (21, 56, 45, 255)
            # Draw a bold geometric V using distance to two line segments.
            def segment_distance(px, py, ax, ay, bx, by):
                vx, vy = bx-ax, by-ay
                wx, wy = px-ax, py-ay
                denom = vx*vx + vy*vy
                t = 0 if denom == 0 else max(0, min(1, (wx*vx + wy*vy)/denom))
                return math.hypot(px-(ax+t*vx), py-(ay+t*vy))
            left = segment_distance(x, y, 39*scale, 34*scale, 63*scale, 91*scale)
            right = segment_distance(x, y, 63*scale, 91*scale, 89*scale, 34*scale)
            if min(left, right) <= max(2.7*scale, 1.0):
                color = (215, 245, 107, 255)
            # Small coral marker at the top-right, part of the brand accent.
            if (x-94*scale)**2 + (y-28*scale)**2 <= (5*scale)**2:
                color = (255, 118, 94, 255)
            row.extend(color)
        rows.append(bytes(row))
    raw = b"".join(rows)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(raw, 9)) + png_chunk(b"IEND", b"")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default=str(REPO_ROOT / "dist" / "voego-air-extension.zip"))
    args = parser.parse_args()
    icons = ROOT / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        (icons / f"icon{size}.png").write_bytes(make_icon(size))
    manifest_path = ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for key, size in (("16", 16), ("32", 32), ("48", 48), ("128", 128)):
        icon_path = icons / f"icon{size}.png"
        if not icon_path.is_file() or icon_path.stat().st_size < 70:
            raise SystemExit(f"Ícone inválido: {icon_path}")
    if manifest.get("manifest_version") != 3:
        raise SystemExit("A extensão precisa usar Manifest V3.")
    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for path in sorted(ROOT.rglob("*")):
            if path.is_file() and path.name not in {"__pycache__"} and "__pycache__" not in path.parts:
                archive.write(path, path.relative_to(ROOT.parent))
    print(f"Pacote criado: {output}")
    print(f"Tamanho: {output.stat().st_size} bytes")

if __name__ == "__main__":
    main()
