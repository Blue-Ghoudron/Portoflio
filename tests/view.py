"""Quick test of one or more views, after a change to index.html or a room.

    ~/.venvs/playwright/bin/python -I tests/view.py '#photography/concerts/jazz' [more views...] [--base URL]

A view is a hash ('#about') or a path ('assets/boulevard/Band/index.html').
Opens each view at 1440 and 390 px and reports JavaScript errors, failed requests,
broken images and sideways scroll. Screenshots: tests/out/view/.
Starts scripts/serve.py on this copy's port if nothing answers there, and stops it after.
Exit 1 + a FAILS list on any problem.
"""
import subprocess, sys, time, urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent
PORTS = {"Portoflio-claude": 8027, "Portoflio-agy": 8028}  # main folder: 8026
argv = sys.argv[1:]
base = argv[argv.index("--base") + 1] if "--base" in argv else f"http://localhost:{PORTS.get(SITE.name, 8026)}/"
views = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] != "--base")] or ["#"]
OUT = SITE / "tests" / "out" / "view"
OUT.mkdir(parents=True, exist_ok=True)


def up():
    try:
        urllib.request.urlopen(base, timeout=2)
        return True
    except OSError:
        return False


server = None
if not up():
    server = subprocess.Popen([sys.executable, "-I", str(SITE / "scripts/serve.py"), base.rstrip("/").rsplit(":", 1)[1]],
                              cwd=SITE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        if up():
            break
        time.sleep(0.1)

fails = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for w, h in ((1440, 900), (390, 844)):
            page = browser.new_page(viewport={"width": w, "height": h})
            problems = []
            page.on("pageerror", lambda e: problems.append(f"JS error: {e}"))
            page.on("console", lambda m: m.type == "error" and problems.append(f"console: {m.text}"))
            page.on("requestfailed", lambda r: problems.append(f"request failed: {r.url}"))
            page.on("response", lambda r: r.status >= 400 and problems.append(f"{r.status}: {r.url}"))
            for v in views:
                problems.clear()
                name = v.strip("#/").replace("/", "_") or "home"
                try:
                    page.goto(base + v, wait_until="networkidle")
                    page.wait_for_timeout(800)
                except Exception as e:
                    fails.append(f"{v} @{w}: did not load ({str(e).splitlines()[0]})")
                    continue
                broken = page.evaluate("[...document.images].filter(i => i.complete && i.getBoundingClientRect().width && !i.naturalWidth).map(i => i.src)")
                problems += [f"broken image: {s}" for s in broken]
                if page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
                    problems.append("sideways scroll")
                page.screenshot(path=str(OUT / f"{name}-{w}.png"))
                fails += [f"{v} @{w}: {m}" for m in dict.fromkeys(problems)]
                print(f"{'FAIL' if problems else 'ok'} {v} @{w}")
            page.close()
        browser.close()
finally:
    if server:
        server.terminate()

if fails:
    print("FAILS:\n- " + "\n- ".join(fails))
    sys.exit(1)
print(f"FAILS: none (shots in tests/out/view/)")
