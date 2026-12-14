"""Visual check: screenshot 5 key pages and compare them with the approved shots.

    ~/.venvs/playwright/bin/python -I tests/visual.py [base-url] [--update]

Needs the site served on this copy's port (scripts/serve.py <port>; 8026 main, 8027 Claude, 8028 agy).
Approved shots: tests/visual/<page>-<width>.png (committed).
New shots + red diff images: tests/out/visual/ (gitignored).
A page fails when more than 1% of its pixels changed. After a change you meant,
look at the new shots, then run with --update to accept them.
Exit 1 + a FAILS list when anything changed or broke.
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APPROVED, OUT = ROOT / "visual", ROOT / "out" / "visual"
PAGES = {
    "home": "#",
    "jazz": "#photography/concerts/jazz",
    "archive": "#photography/archive",
    "about": "#about",
    "connection": "assets/boulevard/Band/index.html",
}
SIZES = {1440: 900, 390: 844}
LIMIT = 0.01  # share of pixels allowed to change (photo decoding, font smoothing)

args = [a for a in sys.argv[1:] if not a.startswith("--")]
PORTS = {"Portoflio-claude": 8027, "Portoflio-agy": 8028}  # main folder: 8026
base = (args[0] if args else f"http://localhost:{PORTS.get(ROOT.parent.name, 8026)}/").rstrip("/") + "/"
update = "--update" in sys.argv


def changed_share(a, b):
    """Share of pixels whose colour moved by more than 40 in any channel; 1.0 if sizes differ."""
    if a.size != b.size:
        return 1.0, None
    diff = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v > 40 else 0)
    return sum(diff.histogram()[255:]) / (a.width * a.height), diff


assert changed_share(Image.new("RGB", (10, 10)), Image.new("RGB", (10, 10)))[0] == 0  # self-check

APPROVED.mkdir(exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
fails = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for w, h in SIZES.items():
        ctx = browser.new_context(viewport={"width": w, "height": h}, reduced_motion="reduce")
        # same theme every run, whatever the last visit saved
        ctx.add_init_script("localStorage.setItem('skm-theme','dark');localStorage.setItem('lbv-theme','dark')")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        for name, path in PAGES.items():
            shot = f"{name}-{w}.png"
            errors.clear()
            try:
                page.goto(base + path, wait_until="networkidle")
                page.wait_for_function("[...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0 && r.right > 0 && r.left < innerWidth }).every(i => i.complete)", timeout=15000)
                page.wait_for_timeout(1500)  # photo reveal queue
                page.screenshot(path=str(OUT / shot), animations="disabled")
            except Exception as e:
                fails.append(f"{shot}: page did not load ({str(e).splitlines()[0]})")
                continue
            if errors:
                fails.append(f"{shot}: JS error {errors[0]}")
            if update:
                (APPROVED / shot).write_bytes((OUT / shot).read_bytes())
                print("approved", shot)
                continue
            if not (APPROVED / shot).exists():
                fails.append(f"{shot}: no approved shot yet (run with --update)")
                continue
            share, diff = changed_share(Image.open(APPROVED / shot).convert("RGB"), Image.open(OUT / shot).convert("RGB"))
            if share > LIMIT:
                if diff:
                    diff.save(OUT / f"{name}-{w}-diff.png")
                fails.append(f"{shot}: {share:.1%} of pixels changed (see tests/out/visual/)")
            else:
                print(f"ok {shot} ({share:.2%})")
        ctx.close()
    browser.close()

if fails:
    print("FAILS:\n- " + "\n- ".join(fails))
    sys.exit(1)
print("FAILS: none")
