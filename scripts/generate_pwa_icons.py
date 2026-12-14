#!/usr/bin/env python3
"""Generate HotelSync PWA icons (white "H" monogram on brand #0F766E) with the stdlib only.

Usage: python3 scripts/generate_pwa_icons.py   (writes PNGs into public/)
The glyph is built from three rectangles and kept inside the central 60% so the same
artwork is safe for maskable icons (W3C safe zone: circle of radius 40% of the width).
"""
import struct
import zlib
from pathlib import Path

BG = (0x0F, 0x76, 0x6E)
FG = (0xFF, 0xFF, 0xFF)
OUT = Path(__file__).resolve().parent.parent / "public"


def png(size: int) -> bytes:
    # Glyph box: 44% of the canvas wide, 50% tall, centred. Stems 11% wide, bar 9% tall.
    gw, gh = round(size * 0.44), round(size * 0.50)
    x0, y0 = (size - gw) // 2, (size - gh) // 2
    stem, bar = round(size * 0.11), round(size * 0.09)
    rows = []
    for y in range(size):
        row = bytearray([0])  # filter type 0
        for x in range(size):
            inx, iny = x0 <= x < x0 + gw, y0 <= y < y0 + gh
            on = inx and iny and (
                x < x0 + stem or x >= x0 + gw - stem or abs(y - (y0 + gh // 2)) < bar // 2 + 1
            )
            row += bytes(FG if on else BG)
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB, opaque
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    for name, size in {
        "icon-192.png": 192,
        "icon-512.png": 512,
        "icon-maskable-512.png": 512,
        "apple-touch-icon.png": 180,
    }.items():
        (OUT / name).write_bytes(png(size))
        print(f"wrote public/{name} ({size}x{size})")
