#!/usr/bin/env python3
"""Diff two same-size PNGs: count pixels differing beyond threshold, report mean abs diff and bbox."""
import sys
from PIL import Image, ImageChops


def diff(a_path, b_path, thr=6):
    a = Image.open(a_path).convert("RGB"); b = Image.open(b_path).convert("RGB")
    if a.size != b.size:
        print(f"{a_path} vs {b_path}: size differs {a.size} vs {b.size}"); return
    pa, pb = a.load(), b.load()
    W, H = a.size
    n = 0; tot = 0.0; x0, y0, x1, y1 = W, H, -1, -1
    for y in range(H):
        for x in range(W):
            ra, ga, ba = pa[x, y]; rb, gb, bb = pb[x, y]
            d = abs(ra - rb) + abs(ga - gb) + abs(ba - bb)
            tot += d
            if d > thr:
                n += 1
                if x < x0: x0 = x
                if x > x1: x1 = x
                if y < y0: y0 = y
                if y > y1: y1 = y
    print(f"{a_path.split('/')[-1]} vs {b_path.split('/')[-1]}: diffPx(>%d)=%d (%.2f%%) meanAbs=%.2f bbox=%s" % (thr, n, 100.0 * n / (W * H), tot / (W * H), (x0, y0, x1, y1) if n else None))


if __name__ == "__main__":
    thr = int(sys.argv[3]) if len(sys.argv) > 3 else 6
    diff(sys.argv[1], sys.argv[2], thr)
