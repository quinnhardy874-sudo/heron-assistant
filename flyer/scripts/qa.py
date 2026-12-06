"""Print-readiness QA for the Heron flyer PDFs. Also stamps TrimBox/BleedBox.
Usage: python3 -I flyer/scripts/qa.py
Exits non-zero if any check fails.
"""
import json, os, re, subprocess, sys, hashlib, tempfile
import numpy as np
from PIL import Image
import pikepdf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
SRC = os.path.join(ROOT, "src")
PHONE = "410-830-0843"
B = 0.125
JOBS = {"letter": ("flyer-letter.pdf", 8.5, 11.0), "half": ("flyer-half.pdf", 5.5, 8.5)}
ACCENT = (0x82, 0x9D, 0x3C)
INK = (0x14, 0x14, 0x14)
BANNED = ["premium", "elevate", "seamless", "top-notch", "trusted", "hassle-free", "look no further",
          "licensed", "insured", "guarantee", "review", "star", "years", "$"]
fails = []


def check(ok, msg):
    print(("  PASS " if ok else "  FAIL ") + msg)
    if not ok:
        fails.append(msg)


def run(*a):
    return subprocess.run(a, capture_output=True, text=True, check=True).stdout


def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(x) for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted([lum(a), lum(b)], reverse=True)
    return (la + 0.05) / (lb + 0.05)


report = json.load(open(os.path.join(OUT, "layout-report.json")))
logo_src = Image.open(os.path.join(SRC, "assets", "heron-logo.png")).convert("RGBA")

for size, (fn, W, H) in JOBS.items():
    pdf = os.path.join(OUT, fn)
    r = report[size]
    print(f"\n== {fn} ==")

    # --- page boxes: stamp TrimBox / BleedBox so the print shop's RIP knows the trim ---
    with pikepdf.open(pdf, allow_overwriting_input=True) as p:
        check(len(p.pages) == 1, f"single page (got {len(p.pages)})")
        pg = p.pages[0]
        mb = [float(x) for x in pg.MediaBox]
        exp = [0, 0, (W + 2 * B) * 72, (H + 2 * B) * 72]
        check(all(abs(a - b) < 0.6 for a, b in zip(mb, exp)), f"MediaBox {mb} == trim+bleed {exp}")
        pg.TrimBox = pikepdf.Array([B * 72, B * 72, (W + B) * 72, (H + B) * 72])
        pg.BleedBox = pikepdf.Array(exp)
        p.save(pdf)
    info = run("pdfinfo", "-box", pdf)
    check("TrimBox" in info and f"{B*72:.2f}" in info, "TrimBox set at 0.125in inset")

    # --- fonts embedded ---
    fonts = run("pdffonts", pdf)
    print("    " + fonts.replace("\n", "\n    ").rstrip())
    rows = [l.split() for l in fonts.splitlines()[2:] if l.strip()]
    names = [x[0] for x in rows]
    check(len(rows) >= 2 and all(re.search(r"Anton|Inter", n) for n in names), f"only Anton + Inter used: {names}")
    # columns: name type encoding emb sub uni objID gen -> emb is 'yes'/'no' at index -5
    check(all(x[-5] == "yes" for x in rows), "all fonts embedded")
    check({re.sub(r"^[A-Z]{6}\+", "", n).split("-")[0] for n in names} <= {"Anton", "Inter"}, "two families only")

    # --- phone number, character for character ---
    txt = run("pdftotext", "-raw", pdf, "-")
    n_phone = txt.count(PHONE)
    digits = re.findall(r"\d[\d\-\s]{8,}\d", txt)
    stray = [d for d in digits if re.sub(r"\s", "", d) != PHONE]
    check(n_phone == 9, f"phone '{PHONE}' appears 9x in PDF text (1 band + 8 tabs): found {n_phone}")
    check(not stray, f"no other number-like strings: {stray}")
    check(r["phoneCount"] == 9 and r["phoneAllMatch"], "DOM: 9 phone nodes, all identical to constant")

    # --- copy rules ---
    low = txt.lower()
    hits = [w for w in BANNED if w in low]
    check(not hits, f"no banned/uninvited words: {hits}")
    check(low.count("call or text for a quote") == 2, f"CTA appears exactly twice (found {low.count('call or text for a quote')})")

    # --- raster checks at 300 dpi ---
    with tempfile.TemporaryDirectory() as td:
        base = os.path.join(td, "r")
        run("pdftoppm", "-r", "300", "-png", "-singlefile", pdf, base)
        im = np.asarray(Image.open(base + ".png").convert("RGB")).astype(int)
    dpi = 300
    Hp, Wp, _ = im.shape
    check(abs(Wp - (W + 2 * B) * dpi) <= 2 and abs(Hp - (H + 2 * B) * dpi) <= 2, f"raster size {Wp}x{Hp}")

    def is_accent(px):
        return np.abs(px - np.array(ACCENT)).sum(axis=-1) < 30

    # bleed: band reaches both page edges (inside the bleed), headline bar reaches left edge
    band_top, band_h = None, None
    # find band rows by scanning the left-most bleed column
    col = is_accent(im[:, 2])
    rows_acc = np.where(col)[0]
    check(len(rows_acc) > 0, "accent colour present in left bleed column")
    groups = np.split(rows_acc, np.where(np.diff(rows_acc) > 1)[0] + 1)
    big = max(groups, key=len)
    mid = (big[0] + big[-1]) // 2
    check(is_accent(im[mid, 0]) and is_accent(im[mid, Wp - 1]), "CTA band runs into bleed on both sides")
    check(len(groups) >= 2, f"headline bar also bleeds off the left edge ({len(groups)} accent runs in bleed column)")

    # nothing but paper in the bleed outside designed bleed elements (no stray clipped content)
    top_strip = im[: int(B * dpi) - 1, :]
    check((top_strip.min(axis=2) > 245).all(), "top bleed strip clean (no clipped content)")

    # logo: rendered region matches the supplied file (no recolor/stretch/crop)
    x0, y0, x1, y1 = r["boxes"]["logoMark"]
    pad = 0.04
    reg = im[int((y0 + B - pad) * dpi): int((y1 + B + pad) * dpi), int((x0 + B - pad) * dpi): int((x1 + B + pad) * dpi)]
    acc_mask = is_accent(reg)
    ys, xs = np.where(acc_mask)
    rw, rh = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
    src_ratio = (913 - 112 + 1) / (919 - 66 + 1)
    check(abs(rw / rh - src_ratio) < 0.02, f"logo aspect preserved ({rw/rh:.3f} vs source {src_ratio:.3f})")
    check(ys.min() > 2 and xs.min() > 2 and ys.max() < reg.shape[0] - 3 and xs.max() < reg.shape[1] - 3, "logo not clipped")
    mean_col = reg[acc_mask].mean(axis=0)
    check(np.abs(mean_col - np.array(ACCENT)).max() < 6, f"logo colour unchanged (mean {mean_col.round(1)})")
    cc = r["logoClearCheck"]
    check(min(cc["above"], cc["below"], cc["right"]) >= cc["required"] - 1e-3, f"logo clear space >= its height on all sides {cc}")
    svc_right = r["boxes"]["services"][2]
    check(svc_right <= r["boxes"]["logoClear"][0] + 1e-3, f"service column ends before logo clear zone ({svc_right:.3f} <= {r['boxes']['logoClear'][0]:.3f})")

    # tabs: dashed vertical lines sit exactly where the layout says, and tab text sits between them
    ty = int((r["tabTop"] + B + 0.6) * dpi)
    strip = im[ty: ty + int(0.4 * dpi)]
    dark_cols = np.where((strip.min(axis=2) < 140).sum(axis=0) > 6)[0]
    found = []
    for x in r["cutLinesX"]:
        xp = (x + B) * dpi
        near = dark_cols[np.abs(dark_cols - xp) < 6]
        found.append(float(np.abs(near.mean() - xp)) / dpi if len(near) else None)
    check(all(f is not None and f < 0.01 for f in found), f"9 cut lines found within 0.01in of target: {[None if f is None else round(f,4) for f in found]}")
    inside = all(t["textL"] > t["left"] + 0.03 and t["textR"] < t["right"] - 0.03 for t in r["tabs"])
    check(inside, "tab text sits inside its cut lines with clearance")
    widths = {round(t["right"] - t["left"], 4) for t in r["tabs"]}
    check(len(widths) == 1, f"all 8 tabs equal width {widths} in")
    check(r["issues"] == [], f"layout engine reported no overflow/safe-area issues {r['issues']}")

    # phone legibility
    # measure the real cap height of the band phone in the raster: dark rows inside the band
    band_rows = big
    sub = im[band_rows[0]:band_rows[-1], int((0.5 + B) * dpi): int((W - 0.5 + B) * dpi)]
    dark = (sub.max(axis=2) < 90)
    drows = np.where(dark.sum(axis=1) > 20)[0]
    grp = np.split(drows, np.where(np.diff(drows) > 3)[0] + 1)
    phone_rows = max(grp, key=len)
    cap_in = (phone_rows[-1] - phone_rows[0] + 1) / dpi
    print(f"    band phone measured cap height: {cap_in:.3f} in; headline {r['headlinePt']}pt > phone {r['phonePt']}pt")
    check(r["phonePt"] < r["headlinePt"], "phone is smaller than headline only")
    check(cap_in >= (0.6 if size == "letter" else 0.38), f"phone cap height {cap_in:.2f}in (6-ft target)")

# contrast
print("\n== contrast ==")
for a, b, name, need in [(INK, (255, 255, 255), "ink on white", 7), (INK, ACCENT, "ink on accent green", 4.5)]:
    c = contrast(a, b)
    check(c >= need, f"{name}: {c:.2f}:1 (need {need})")
print(f"  info white on accent would be {contrast((255,255,255), ACCENT):.2f}:1, so white text is not used on green")

# source file integrity
h = hashlib.sha256(open(os.path.join(SRC, "assets", "heron-logo.png"), "rb").read()).hexdigest()
check(h.startswith("971fe538e296"), f"logo file is byte-identical to the upload (sha256 {h[:12]}...)")

print(f"\n{'ALL CHECKS PASSED' if not fails else str(len(fails)) + ' FAILED'}")
sys.exit(1 if fails else 0)
