# Heron Landscaping: winter flyer (gutter cleaning + snow removal)

Deliverables are in `out/`:
- `flyer-letter.pdf`: 8.5x11 trim, 0.125in bleed (page 8.75x11.25), TrimBox/BleedBox set
- `flyer-half.pdf`: 5.5x8.5 trim, 0.125in bleed (page 5.75x8.75), TrimBox/BleedBox set
- `preview-*.png`: trimmed previews (150 dpi); `proof-*-guides.png` red = trim, blue = 0.5in safe area
- `layout-report.json`: measured geometry used by QA

Print-shop notes: RGB PDF (brand green #829D3C, ink #141414). Ask the shop to convert to CMYK and send a proof.
No crop marks; the bleed is built in. Dashed lines on the tabs are printed cut guides.

## Rebuild
```
node flyer/scripts/build.js           # HTML -> PDF (Playwright/Chromium)
python3 -I flyer/scripts/qa.py        # checks + stamps TrimBox/BleedBox (needs: pip install pikepdf; poppler-utils)
python3 -I flyer/scripts/previews.py  # PNG previews
python3 -I flyer/scripts/extract_colors.py flyer/src/assets/heron-logo.png   # brand colour from logo
```
All copy (phone, headline, service lines) lives in one block at the top of the script in `src/flyer.html`.
Fonts: Anton (headline) + Inter (body), SIL OFL, in `src/fonts/`.
