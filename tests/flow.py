"""Click-through test: every menu link, the CTA, About, logo, theme switch, photo viewer,
every room inside the L'Boulevard frame, and each Boulevard page on its own, at phone/tablet/desktop.

    python3 -m http.server 8026 --bind 127.0.0.1          # from the repo root
    ~/.venvs/playwright/bin/python -I tests/flow.py [base-url] [mobile|tablet|desktop]   # default http://localhost:8026/, every size

With no size the three sizes run at the same time, one process each (203 s instead of 308 s on 10.12.2026).
Run nothing else beside it: with other browser tests going, its page reloads passed the 30 s limit.

Prints FAILS: none and exits 0 when everything works; screenshots go to tests/out/flow/.
"""
import os
import subprocess
import sys

from playwright.sync_api import sync_playwright

B = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8026/').rstrip('/') + '/'
L = B + "assets/boulevard/"
ROOMS = ['index.html', 'Band/index.html', 'Movement/index.html', 'Faces/index.html']
SIZES = {'mobile': (390, 844), 'tablet': (820, 1180), 'desktop': (1440, 900)}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'flow')
os.makedirs(OUT, exist_ok=True)

ONLY = sys.argv[2] if len(sys.argv) > 2 else None
if not ONLY:  # the full run: one child per size, their lines gathered here
    kids = [subprocess.Popen([sys.executable, '-I', os.path.abspath(__file__), B, vn], stdout=subprocess.PIPE, text=True) for vn in SIZES]
    outs = [k.communicate()[0] for k in kids]; lines = [l for o in outs for l in o.splitlines()]
    # a child that stops on an error prints no FAILS line: that is a fail too, never "none"
    bad = [l for l in lines if l.startswith('FAILS:') and l != 'FAILS: none'] + [f'FAILS: {vn} stopped on an error (see it above)' for vn, o in zip(SIZES, outs) if 'FAILS:' not in o]
    print('\n'.join([l for l in lines if not l.startswith('FAILS:')] + (bad or ['FAILS: none'])))
    sys.exit(1 if bad else 0)

fails = []
def ok(cond, msg):
    if not cond:
        fails.append(msg)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for vn, (w, h) in [(ONLY, SIZES[ONLY])]:
        pg = browser.new_page(viewport={'width': w, 'height': h})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('response', lambda r: r.status >= 400 and errs.append(f'{r.status} {r.url}'))
        mob = w <= 820  # the side menu folds into a burger below 820px

        def menu():
            if mob:
                pg.click('.burger')
            elif pg.evaluate("document.documentElement.dataset.nav === 'fold'"):
                pg.click('#fold')  # PC: the glass panel starts folded on a first visit
                pg.wait_for_timeout(350)

        def home():
            pg.goto(B + 'index.html')
            pg.wait_for_selector('.home .sel [data-zoom]')
            if not mob and pg.evaluate("document.documentElement.dataset.nav !== 'fold'"):
                pg.click('#fold')  # PC: an open glass panel is remembered, and a click on the page would only close it
                pg.wait_for_timeout(350)

        home()
        pg.screenshot(path=f'{OUT}/home_{vn}.png')

        menu()
        t0 = pg.evaluate('document.documentElement.dataset.theme')
        pg.click('#theme')
        ok(pg.evaluate('document.documentElement.dataset.theme') != t0, f'{vn} home theme switch')

        home(); pg.click('.sel[data-for=photography] .all'); pg.wait_for_selector('main h2')  # the home page's way into the work
        ok(pg.url.endswith('#photography'), f'{vn} home preview -> {pg.url}')
        home(); menu(); pg.click('.meta a[href="#about"]'); pg.wait_for_selector('.about')
        menu(); pg.click('.logo'); pg.wait_for_selector('.home .sel [data-zoom]')

        pg.click('.home [data-zoom]')
        ok(pg.locator('#lb.on').is_visible(), f'{vn} hero viewer opens')
        for key in ['Tab'] * 6 + ['Shift+Tab'] * 6:  # pf-qsm.29: focus must stay inside the open viewer
            pg.keyboard.press(key)
            ok(pg.evaluate('!!document.activeElement.closest("#lb")'), f'{vn} {key} leaves the open viewer')
        pg.keyboard.press('Escape')
        ok(not pg.locator('#lb.on').count(), f'{vn} viewer closes on Esc')

        # pf-qsm.29: links in closed menu sections must not take focus
        hidden = pg.evaluate('''[...document.querySelectorAll('#work a, #work button')]
            .filter(e => e.checkVisibility({visibilityProperty: true}) && e.closest('.list') && !e.closest('.open > .list')).length''')
        ok(hidden == 0, f'{vn} {hidden} links in closed menu sections can take focus')

        # pf-qsm.28: no page taller than the screen when there is nothing more to show
        for route in ['', '#photography/boulevard']:
            pg.goto(B + 'index.html' + route); pg.wait_for_timeout(600)
            extra = pg.evaluate('document.documentElement.scrollHeight - innerHeight')
            if route:  # the home page scrolls on into the photography preview
                ok(extra <= 0, f'{vn} index.html{route} is {extra}px taller than the screen')

        hrefs = pg.eval_on_selector_all('#work a[href^="#"]', 'as => as.map(a => a.getAttribute("href"))')
        ok(len(hrefs) > 0, f'{vn} no menu links found')
        for hr in hrefs:
            home(); menu()
            pg.click(f'[data-sec="{hr[1:].split("/")[0]}"]>.tog')
            a = pg.locator(f'#work a[href="{hr}"]').first
            g = a.locator('xpath=ancestor::li[contains(@class,"gsec")]')
            if g.count() and g.locator(':scope>.tog').count():
                g.locator(':scope>.tog').click()
            pg.wait_for_timeout(350)  # fold-out animation
            ps = a.locator('xpath=ancestor::li[contains(@class,"psec")]')
            if ps.count() and a.evaluate('el => el.classList.contains("tab")'):
                ps.locator(':scope>a').click()
                if mob:
                    menu()
                pg.wait_for_timeout(350)
            a.click()
            if 'boulevard' in hr:
                pg.frame_locator('.lbv iframe').locator('main.wrap').wait_for()
                ok(pg.url.endswith(hr), f'{vn} {hr}')
                continue
            pg.wait_for_selector('main .proj h2')  # the new page, not the home page's own h2s (the glass panel folds on that page change)
            ok(pg.url.endswith(hr), f'{vn} menu {hr} -> {pg.url}')
            n = pg.locator('main [data-zoom]').count()
            pg.locator('main [data-zoom]').first.click()
            ok(pg.locator('#lb.on').is_visible(), f'{vn} {hr} viewer opens')
            if not mob and n > 1:  # arrows are hidden on small screens
                pg.click('#lb-n')
                ok(pg.inner_text('#lb-k').startswith('0002'), f'{vn} {hr} viewer next')
            pg.click('#lb-x')
            ok(not pg.locator('#lb.on').count(), f'{vn} {hr} viewer closes')

        # the exhibition inside the frame: no inner top bar (the sidebar handles rooms and theme; full screen keeps it), and the sidebar theme switch reaching the frame
        pg.goto(B + 'index.html#photography/boulevard'); f = pg.frame_locator('.lbv iframe'); f.locator('main.wrap').wait_for(); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/lbv_frame_{vn}.png')
        ok(f.locator('.top').count() == 1 and not f.locator('.top').is_visible(), f'{vn} inner top bar hidden inside the portfolio')
        # pf-qsm.2: a room opened from the hub's doors is kept in the address, so refresh and shared links reopen it
        for room in ['Movement', 'Band', 'Faces']:
            pg.goto(B + 'index.html#photography/boulevard')
            f = pg.frame_locator('.lbv iframe'); f.locator('main.wrap').wait_for()
            f.locator(f'a[href*="{room}/"] >> visible=true').first.click(); pg.wait_for_timeout(600)
            ok(pg.url.endswith(f'#photography/boulevard/{room}'), f'{vn} room {room} not in address: {pg.url}')
            pg.reload(); pg.wait_for_timeout(800)
            ok(f'/{room}/index.html' in pg.frames[1].url, f'{vn} refresh in {room} -> {pg.frames[1].url}')
        for hr in hrefs + ['#about']:
            pg.goto(B + 'index.html' + hr); pg.reload(); pg.wait_for_timeout(300)
            ok(pg.url.endswith(hr) and pg.locator('main section').count() == 1, f'{vn} refresh on {hr}')

        pg.goto(B + 'index.html#photography/boulevard')
        f = pg.frame_locator('.lbv iframe'); f.locator('main.wrap').wait_for(); pg.wait_for_timeout(300)
        b0 = pg.evaluate('document.body.dataset.lbv')
        menu(); pg.click('#theme'); pg.wait_for_timeout(200)
        f_theme = f.locator(':root').evaluate('el => el.dataset.theme')
        ok(pg.evaluate('document.body.dataset.lbv') != b0 and f_theme != b0, f"{vn} sidebar theme reaches the L'Boulevard frame")
        pg.click('#theme')
        if mob:
            menu()

        # each Boulevard page on its own
        for room in ROOMS:
            pg.goto(L + room); pg.wait_for_load_state('load')
            pg.screenshot(path=f"{OUT}/lbv_{room.split('/')[0].replace('.html', '')}_{vn}.png")
            links = pg.eval_on_selector_all('.pages a', 'as => as.map(a => a.href)')
            for i, href in enumerate(links):
                pg.goto(L + room); pg.wait_for_load_state('load')
                pg.locator('.pages a').nth(i).click(); pg.wait_for_load_state('load')
                ok(pg.url == href, f'{vn} {room} nav {i} -> {pg.url}')
            pg.goto(L + room); pg.wait_for_load_state('load')
            t0 = pg.evaluate('document.documentElement.dataset.theme')
            pg.click('#theme')
            ok(pg.evaluate('document.documentElement.dataset.theme') != t0, f'{vn} {room} theme switch')
            pg.click('#theme')
            for i in range(pg.locator('.handles a').count()):
                ok(pg.locator('.handles a').nth(i).get_attribute('href').startswith('https://'), f'{vn} {room} handle {i}')
            sx = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
            ok(sx <= 0, f'{vn} {room} scrolls sideways by {sx}px')

        pg.goto(B + 'index.html')
        sx = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
        ok(sx <= 0, f'{vn} home scrolls sideways by {sx}px')
        ok(not errs, f'{vn} errors: {errs[:5]}')
        print(f'{vn}: {len(hrefs)} menu links, {len(ROOMS)} Boulevard pages')
        pg.close()
    browser.close()

print('FAILS:', fails or 'none')
sys.exit(1 if fails else 0)
