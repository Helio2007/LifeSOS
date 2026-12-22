#!/usr/bin/env python3
"""Write electron/icon.png and electron/icon.ico (no third-party deps)."""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "electron"
SIZE = 256


def pixel(x: int, y: int) -> bytes:
    cx, cy = SIZE / 2, SIZE / 2
    dx, dy = x - cx, y - cy
    r2 = dx * dx + dy * dy
    # navy disc
    if r2 > (118 * 118):
        return b"\x00\x00\x00\x00"
    # inner glow
    if r2 > (108 * 108):
        return b"\x12\x3d\x5c\xff"
    # red cross (emergency)
    bar = 22
    arm = 70
    if abs(dx) < bar and abs(dy) < arm:
        return b"\xe8\x3b\x3b\xff"
    if abs(dy) < bar and abs(dx) < arm:
        return b"\xe8\x3b\x3b\xff"
    return b"\x0b\x1a\x28\xff"


def png_bytes(size: int) -> bytes:
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        scale = SIZE / size
        for x in range(size):
            raw.extend(pixel(int(x * scale), int(y * scale)))
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    return b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            chunk(b"IHDR", ihdr),
            chunk(b"IDAT", zlib.compress(bytes(raw), 9)),
            chunk(b"IEND", b""),
        ]
    )


def ico_from_png(png: bytes, size: int) -> bytes:
    # ICONDIR + one ICONDIRENTRY + PNG payload (Vista+)
    header = struct.pack("<HHH", 0, 1, 1)
    entry = struct.pack(
        "<BBBBHHII",
        size if size < 256 else 0,
        size if size < 256 else 0,
        0,
        0,
        1,
        32,
        len(png),
        22,
    )
    return header + entry + png


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    png = png_bytes(256)
    (ROOT / "icon.png").write_bytes(png)
    (ROOT / "icon.ico").write_bytes(ico_from_png(png, 256))
    print("wrote", ROOT / "icon.png", ROOT / "icon.ico")


if __name__ == "__main__":
    main()
