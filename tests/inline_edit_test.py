"""Click-to-edit mode + Full Editor bidirectional sync (scripts/serve.py + inline-edit.js + tools/pages.html).

    ~/.venvs/playwright/bin/python -I tests/inline_edit_test.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8098
B = f'http://localhost:{PORT}/'
FAILS = []
ok = lambda c, m: c or FAILS.append(m)

tmp = tempfile.mkdtemp(prefix='skimart-inline-')
for d in ['assets/home', 'assets/archive', 'data', 'tools']:
    shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d))
shutil.copy(os.path.join(ROOT, 'index.html'), tmp)
srv = subprocess.Popen(
    [sys.executable, '-I', os.path.join(ROOT, 'scripts/serve.py'), str(PORT)],
    env={**os.environ, 'SKIMART_ROOT': tmp},
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)


def post_edit(payload, headers=None):
    req = urllib.request.Request(
        B + '__edit-html',
        data=json.dumps(payload).encode('utf-8'),
        method='POST',
        headers={'Content-Type': 'application/json', **(headers or {})},
    )
    try:
        return urllib.request.urlopen(req).status
    except urllib.error.HTTPError as e:
        return e.code


try:
    for _ in range(50):
        try:
            urllib.request.urlopen(B + '__can-save')
            break
        except OSError:
            time.sleep(0.1)

    plain = urllib.request.urlopen(urllib.request.Request(B + 'index.html', headers={'Accept': 'text/html'})).read().decode('utf-8')
    ok('inline-edit.js' not in plain, 'normal mode does not inject inline-edit.js')

    injected = urllib.request.urlopen(urllib.request.Request(B + 'index.html?edit=1', headers={'Accept': 'text/html'})).read().decode('utf-8')
    ok('inline-edit.js' in injected and 'skm-edit-token' in injected, '?edit=1 injects inline-edit.js and token')
    token_m = re.search(r'<meta name="skm-edit-token" content="([a-f0-9]+)">', injected)
    token = token_m.group(1) if token_m else ''
    ok(bool(token), 'token extracted from injected HTML')

    disk_html = open(os.path.join(tmp, 'index.html'), encoding='utf-8').read()
    ok('inline-edit.js' not in disk_html, 'disk index.html stays untouched by injection')

    ok(post_edit({'path': 'index.html', 'old': 'x', 'new': 'y'}, {'X-Skimart-Save': '1', 'Origin': B.rstrip('/')}) == 403, 'missing edit token: refused')
    ok(post_edit({'path': 'index.html', 'old': 'x', 'new': 'y'}, {'X-Skimart-Save': '1', 'X-Skimart-Token': token, 'Origin': 'https://evil.example'}) == 403, 'bad origin: refused')
    ok(post_edit({'path': 'scripts/serve.py', 'old': 'PORT', 'new': 'X'}, {'X-Skimart-Save': '1', 'X-Skimart-Token': token, 'Origin': B.rstrip('/')}) == 403, 'disallowed path: refused')
    ok(post_edit({'path': 'index.html', 'old': 'NONEXISTENT_SENTENCE_XYZ', 'new': 'X'}, {'X-Skimart-Save': '1', 'X-Skimart-Token': token, 'Origin': B.rstrip('/')}) == 404, 'missing old text: 404')

    soualem_imgs_before = json.loads(
        '[' + re.search(r"\{id:'soualem'.*?imgs:\[(.*?)\]", disk_html).group(1) + ']'
    )
    first_img = soualem_imgs_before[0]

    with sync_playwright() as p:
        pg = p.chromium.launch().new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))

        # 1. Edit Home roles + Home name + Home bio in live inline editor
        pg.goto(B + '?edit=1')
        pg.wait_for_selector('#skm-edit-bar')
        pg.wait_for_selector('[data-site="homeBio"][data-skm-editable]')
        pg.locator('[data-site="homeRoles"]').fill('Street & Concert Photographer')
        pg.locator('[data-site="homeName"]').fill('Simo\nGhoujlami')
        pg.locator('[data-site="homeBio"]').fill('Updated inline bio for test.')
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")

        # 2. Edit About big quote in live inline editor
        pg.goto(B + '?edit=1#about')
        pg.wait_for_selector('[data-site="aboutBig"][data-skm-editable]')
        pg.locator('[data-site="aboutBig"]').fill('Live moments.\nRaw frames.')
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")

        # 3. Verify live edits appear in Full Editor (#sitebtn) and edit roles back from Full Editor
        pg.goto(B + 'tools/pages.html')
        pg.wait_for_selector('#sitebtn')
        pg.click('#sitebtn')
        pg.wait_for_selector('#siteform [data-site-key="homeRoles"]')
        ok(pg.input_value('#siteform [data-site-key="homeRoles"]') == 'Street & Concert Photographer', 'live roles synced into Full Editor')
        ok(pg.input_value('#siteform [data-site-key="homeBio"]') == 'Updated inline bio for test.', 'live homeBio synced into Full Editor')
        ok(pg.input_value('#siteform [data-site-key="aboutBig"]') == 'Live moments.\nRaw frames.', 'live aboutBig synced into Full Editor')

        pg.fill('#siteform [data-site-key="homeRoles"]', 'Visual Artist · Casablanca')
        pg.click('#save')
        pg.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
        ok(pg.text_content('#errors') == '', 'Full Editor save error: ' + pg.text_content('#errors'))

        # 4. Verify Full Editor edit appears on live site + edit project title, info, bio, caption, hide
        pg.goto(B + '?edit=1')  # the roles line is on the home page only
        pg.wait_for_selector('[data-site="homeRoles"]')
        ok(pg.text_content('[data-site="homeRoles"]') == 'Visual Artist · Casablanca', 'Full Editor roles synced back to live site')
        pg.goto(B + '?edit=1#photography/soualem')
        pg.wait_for_selector('section.proj > h2[data-skm-editable]')

        pg.locator('section.proj > h2').fill('Soualem Edited')
        pg.locator('section.proj .skm-info-val').fill('Soualem · 2026')
        pg.locator('section.proj .skm-add-bio').click()
        pg.locator('section.proj > .bio').fill('First bio line.\nSecond bio line.')
        pg.locator('section.proj .grid figure figcaption .cam').first.fill('Canon 70D · Inline Test')
        pg.locator('section.proj .grid figure').first.hover()
        pg.locator('section.proj .grid figure .skm-fig-bar button[data-act="hide"]').first.click()
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")
        ok(not errs, f'page errors: {errs}')

    final_html = open(os.path.join(tmp, 'index.html'), encoding='utf-8').read()
    final_labels = open(os.path.join(tmp, 'assets/home/labels.js'), encoding='utf-8').read()
    ok("name:'Soualem Edited'" in final_html, 'project title saved to WORK in index.html')
    ok("info:'Soualem · 2026'" in final_html, 'project info saved to WORK in index.html')
    ok("bio:'First bio line.\\nSecond bio line.'" in final_html, 'project bio saved to WORK in index.html')
    ok(f"hid:['{first_img}']" in final_html or f'hid:["{first_img}"]' in final_html, 'hidden photo moved to hid in WORK')
    ok(os.path.exists(os.path.join(tmp, f'assets/home/{first_img}.jpg')), 'hidden photo file kept on disk')
    ok(f'"{first_img}": "Canon 70D · Inline Test"' in final_labels, 'caption saved to labels.js')
    ok('inline-edit.js' not in final_html and 'skm-edit-token' not in final_html, 'no editor tags leaked into disk index.html (?edit=1)')
finally:
    srv.terminate()
    srv.wait()
    shutil.rmtree(tmp)

# Dedicated --edit mode test (port 8099): verify fetch() never gets injected HTML and saves never leak editor tags
tmp_edit = tempfile.mkdtemp(prefix='skimart-editmode-')
for d in ['assets/home', 'assets/archive', 'data', 'tools']:
    shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp_edit, d))
os.makedirs(os.path.join(tmp_edit, 'assets/boulevard'), exist_ok=True)
shutil.copy(os.path.join(ROOT, 'assets/boulevard/index.html'), os.path.join(tmp_edit, 'assets/boulevard/index.html'))
shutil.copy(os.path.join(ROOT, 'index.html'), tmp_edit)
EDIT_PORT = 8099
EB = f'http://localhost:{EDIT_PORT}/'
srv_edit = subprocess.Popen(
    [sys.executable, '-I', os.path.join(ROOT, 'scripts/serve.py'), '--edit', str(EDIT_PORT)],
    env={**os.environ, 'SKIMART_ROOT': tmp_edit},
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
try:
    for _ in range(50):
        try:
            urllib.request.urlopen(EB + '__can-save')
            break
        except OSError:
            time.sleep(0.1)

    nav_html = urllib.request.urlopen(urllib.request.Request(EB + 'index.html', headers={'Accept': 'text/html'})).read().decode('utf-8')
    ok('inline-edit.js' in nav_html and 'skm-edit-token' in nav_html, '--edit injects on browser navigation')

    raw_fetch = urllib.request.urlopen(urllib.request.Request(EB + 'index.html', headers={'Accept': '*/*'})).read().decode('utf-8')
    ok('inline-edit.js' not in raw_fetch and 'skm-edit-token' not in raw_fetch, '--edit skips injection on non-navigation fetch')

    raw_hdr = urllib.request.urlopen(urllib.request.Request(EB + 'index.html', headers={'Accept': 'text/html', 'X-Skimart-Raw': '1'})).read().decode('utf-8')
    ok('inline-edit.js' not in raw_hdr, '--edit skips injection when X-Skimart-Raw is 1')

    leak_req = urllib.request.Request(
        EB + 'index.html',
        data=b'<meta name="skm-edit-token" content="abc">',
        method='PUT',
        headers={'X-Skimart-Save': '1', 'Origin': EB.rstrip('/')},
    )
    try:
        leak_code = urllib.request.urlopen(leak_req).status
    except urllib.error.HTTPError as e:
        leak_code = e.code
    ok(leak_code == 400, f'PUT containing skm-edit-token refused with 400 (got {leak_code})')

    with sync_playwright() as p:
        pg = p.chromium.launch().new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(EB)
        pg.wait_for_selector('[data-site="homeRoles"][data-skm-editable]')
        pg.locator('[data-site="homeRoles"]').fill('Test & <safe> $&')
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")

        pg.goto(EB + 'tools/pages.html')
        pg.wait_for_selector('#sitebtn')
        pg.click('#sitebtn')
        pg.wait_for_selector('#siteform [data-site-key="homeRoles"]')
        ok(pg.input_value('#siteform [data-site-key="homeRoles"]') == 'Test & <safe> $&', '--edit tricky roles synced to Full Editor')
        pg.fill('#siteform [data-site-key="homeRoles"]', 'Clean </script> $&')
        pg.click('#save')
        pg.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
        ok(pg.text_content('#errors') == '', '--edit Full Editor save error: ' + pg.text_content('#errors'))

        # Two consecutive saves on the same L'Boulevard text (Review 2 #6)
        pg.goto(EB + 'assets/boulevard/index.html')
        pg.wait_for_selector('p.statement[data-skm-editable]')
        pg.locator('p.statement').fill('First & <edit>.')
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")
        pg.locator('p.statement').fill('Second & <edit>.')
        pg.locator('#skm-save').click()
        pg.wait_for_function("document.getElementById('skm-status').textContent === 'Saved ✓'")
        ok(not errs, f'--edit page errors: {errs}')

    disk_edit_html = open(os.path.join(tmp_edit, 'index.html'), encoding='utf-8').read()
    disk_lbv_html = open(os.path.join(tmp_edit, 'assets/boulevard/index.html'), encoding='utf-8').read()
    ok('inline-edit.js' not in disk_edit_html and 'skm-edit-token' not in disk_edit_html, 'no editor tags leaked into disk index.html (--edit)')
    ok('Clean \\u003c/script> $&' in disk_edit_html, 'safe escaping saved to disk under --edit')
    ok('Second &amp; &lt;edit&gt;.' in disk_lbv_html, 'second consecutive Boulevard edit saved cleanly with HTML escaping')
finally:
    srv_edit.terminate()
    srv_edit.wait()
    shutil.rmtree(tmp_edit)

print('FAILS:', FAILS or 'none')
sys.exit(1 if FAILS else 0)
