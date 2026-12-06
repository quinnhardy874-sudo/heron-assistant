"""PNG previews: trimmed (what lands on the pole) + proof with bleed/trim/safe guides.
Usage: python3 -I flyer/scripts/previews.py
"""
import os, subprocess, tempfile
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
B, M, DPI = 0.125, 0.5, 150
for size, (fn, W, H) in {"letter": ("flyer-letter.pdf", 8.5, 11), "half": ("flyer-half.pdf", 5.5, 8.5)}.items():
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(["pdftoppm", "-r", str(DPI), "-png", "-singlefile", os.path.join(OUT, fn), os.path.join(td, "r")], check=True)
        im = Image.open(os.path.join(td, "r.png")).convert("RGB")
    b = round(B * DPI)
    im.crop((b, b, b + round(W * DPI), b + round(H * DPI))).save(os.path.join(OUT, f"preview-{size}.png"))
    proof = im.copy()
    d = ImageDraw.Draw(proof)
    d.rectangle([b, b, b + W * DPI, b + H * DPI], outline=(220, 0, 0), width=2)            # trim
    s = round((B + M) * DPI)
    d.rectangle([s, s, s + (W - 2 * M) * DPI, s + (H - 2 * M) * DPI], outline=(0, 120, 255), width=1)  # safe
    proof.save(os.path.join(OUT, f"proof-{size}-guides.png"))
    print("wrote", f"preview-{size}.png", f"proof-{size}-guides.png", im.size)
