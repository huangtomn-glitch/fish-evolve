#!/usr/bin/env python3
"""Small PIL-only image stats for r1 verification (mean luminance, contrast, dark/bright fraction, saturation, edge energy)."""
import sys, math
from PIL import Image


def stats(p, label=None):
    im = Image.open(p).convert("RGB")
    W, H = im.size
    px = im.load()
    n = 0
    s = s2 = dark = bright = sat = edge = 0.0
    prev_row = None
    for y in range(0, H, 2):
        row = []
        for x in range(0, W, 2):
            r, g, b = px[x, y]
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b
            row.append(L)
            s += L; s2 += L * L; n += 1
            if L < 20: dark += 1
            if L > 200: bright += 1
            mx = max(r, g, b); mn = min(r, g, b)
            sat += (mx - mn) / max(1, mx)
        if prev_row is not None:
            for i in range(1, len(row)):
                edge += abs(row[i] - row[i - 1]) + abs(row[i] - prev_row[i])
        prev_row = row
    m = s / n
    var = max(0.0, s2 / n - m * m)
    print(f"{label or p}: {W}x{H} meanL={m:.1f} stdL={math.sqrt(var):.1f} dark<20={dark/n:.3f} bright>200={bright/n:.3f} sat={sat/n:.3f} edge={edge/n:.2f}")


if __name__ == "__main__":
    for a in sys.argv[1:]:
        stats(a)
