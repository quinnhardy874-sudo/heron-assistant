"""Extract brand colors and the visible-mark bounding box from the supplied logo.
Usage: python3 -I extract_colors.py path/to/logo.png
"""
import sys, json
import numpy as np
from PIL import Image

img = Image.open(sys.argv[1]).convert("RGBA")
a = np.asarray(img).astype(int)
rgb, alpha = a[..., :3], a[..., 3]
opaque = alpha > 200
# Visible mark = opaque and not near-white
nonwhite = opaque & (rgb.min(axis=2) < 235)
ys, xs = np.where(nonwhite)
bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]

# Quantize the non-white pixels and rank by frequency
px = rgb[nonwhite]
q = (px // 8) * 8 + 4
vals, counts = np.unique(q, axis=0, return_counts=True)
order = counts.argsort()[::-1]
top = vals[order[0]]
# Average all pixels within a tolerance of the dominant bucket for a stable value
near = np.abs(px - top).sum(axis=1) < 36
mean = px[near].mean(axis=0).round().astype(int)
hexc = "#{:02X}{:02X}{:02X}".format(*mean)
transparent_frac = float((alpha < 10).mean())
print(json.dumps({
    "size": img.size,
    "mark_bbox_px": bbox,
    "mark_w_frac": (bbox[2]-bbox[0]+1)/img.size[0],
    "mark_h_frac": (bbox[3]-bbox[1]+1)/img.size[1],
    "transparent_fraction": round(transparent_frac, 3),
    "dominant_color": hexc,
    "dominant_share_of_mark": round(float(near.mean()), 3),
    "secondary": "#FFFFFF (silhouette + wordmark)",
}, indent=2))
