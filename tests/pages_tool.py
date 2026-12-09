"""Page editor (tools/pages.html): reorder, remove, featured, menu photo, add a file, save.
Saving goes to an in-memory folder (reads come from the server), so the site itself is never written.

    ~/.venvs/playwright/bin/python -I tests/pages_tool.py [base-url]   # default http://localhost:8026/
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

B = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8026/').rstrip('/') + '/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILS = []
ok = lambda c, m: c or FAILS.append(m)

# a folder handle whose files are the server's until written; writes and deletions are recorded
FAKE_DIR = """
window.__fs = {writes: {}, removed: []};
const read = p => fetch('/' + p, {cache: 'no-store'}).then(r => { if (!r.ok) throw new DOMException(p, 'NotFoundError'); return r.blob(); });
const dirAt = path => ({kind: 'directory',
  getDirectoryHandle: async n => dirAt(path + n + '/'),
  getFileHandle: async (n, o = {}) => { const p = path + n;
    if (!(p in __fs.writes) && !o.create) await read(p);
    return {kind: 'file', getFile: async () => new File([p in __fs.writes ? __fs.writes[p] : await read(p)], n),
      createWritable: async () => { let d; return {write: async x => { d = x; }, close: async () => { __fs.writes[p] = d; }}; }}; },
  removeEntry: async n => { __fs.removed.push(path + n); }});
window.showDirectoryPicker = async () => dirAt('');
"""

html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
orig = json.loads('[' + re.search(r"\{id:'soualem'.*?imgs:\[(.*?)\]", html).group(1) + ']')

with sync_playwright() as p:
    pg = p.chromium.launch().new_page(viewport={'width': 1440, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(FAKE_DIR)
    pg.route('**/__can-save', lambda r: r.fulfill(status=404))  # the fake folder, never scripts/serve.py writing the real site
    pg.goto(B + 'tools/pages.html'); pg.wait_for_selector('.tiles li')
    pg.select_option('#page', 'photography|soualem|'); pg.wait_for_timeout(200)
    tile = lambda i, a: pg.locator(f'.tiles li[data-i="{i}"] [data-a="{a}"]')
    ok(pg.locator('.tiles li').count() == len(orig), f'soualem shows {pg.locator(".tiles li").count()} of {len(orig)}')
    tile(0, 'right').click()                        # o1 o0 o2 o3 ...
    ok(pg.evaluate('document.activeElement.dataset.a') == 'right', 'focus follows the moved photo')
    tile(1, 'x').click()                            # o1 o2 o3 ...   (o0 removed)
    was = tile(0, 'star').get_attribute('aria-pressed') == 'true'  # your selection may already hold o1
    tile(0, 'star').click()                         # o1 in or out of Selected work
    tile(2, 'th').click()                           # o3 menu photo: the crop window opens
    pg.wait_for_selector('#cropdlg[open]'); f0 = pg.locator('#crop-frame').bounding_box()
    pg.keyboard.press('Shift+ArrowDown'); pg.keyboard.press('ArrowRight'); f1 = pg.locator('#crop-frame').bounding_box()
    ok(abs(f0['width'] / f0['height'] - 1.6) < .02 and f1 != f0, f'a 16:10 frame the arrow keys move: {f0} → {f1}')
    pg.click('#crop-ok'); pg.wait_for_selector('#cropdlg', state='hidden')  # use crop closes the window
    pg.once('dialog', lambda d: d.accept("Soualem's Fields")); pg.click('#rename')
    ok("Soualem's Fields" in pg.locator('#page option:checked').inner_text(), 'rename shows in the page list')
    pg.set_input_files('#files', files=[{'name': 'IMG_7777.jpg', 'mimeType': 'image/jpeg',
                                         'buffer': open(os.path.join(ROOT, 'assets/home/soualem-9173.jpg'), 'rb').read()}])
    pg.wait_for_selector('.tiles li.new')
    ok('no camera line' in pg.locator('.tiles li.new').inner_text(), 'a web copy has no camera line')
    ok((tile(0, 'star').get_attribute('aria-pressed') == 'true') != was, 'the star flips')
    # Selected work: starts from what the site shows, gets the starred photo at the end; reorder, take one out
    pg.click('#selbtn'); pg.wait_for_timeout(200)  # the section's Selected work
    ok(pg.input_value('#page') == 'selected|photography' and pg.locator('#page optgroup option[value^="design|"]').count() == 0, 'Selected work is a button; the list holds this section only')
    sel = pg.eval_on_selector_all('.tiles li', 'ls => ls.map(l => l.dataset.id)')
    ok((orig[1] in sel) != was and (was or sel[-1] == orig[1]), f'starring adds at the end, unstarring takes out: {sel[-3:]}')
    ok(pg.locator('.add:not([hidden])').count() == 0 and pg.locator('[data-a=th], [data-a=star]').count() == 0, 'no menu photo, star or add on Selected work')
    tile(0, 'right').click(); tile(1, 'x').click()
    want_sel = [sel[1]] + sel[2:]
    # Design: every poster until chosen; take the first one out
    pg.click('#secs [data-sid=design]'); pg.wait_for_timeout(200)  # another section: its Selected work
    ok(pg.input_value('#page') == 'selected|design', f'a section button keeps Selected work: {pg.input_value("#page")}')
    des = pg.eval_on_selector_all('.tiles li', 'ls => ls.map(l => l.dataset.id)')
    saved_des = json.loads(re.search(r'^const SELECTED = (\{.*\});$', html, re.M).group(1)).get('design') or []
    ok(len(des) == (len(saved_des) or 39), f'design selection starts as the site shows it (its list, else every poster): {len(des)}')
    tile(0, 'x').click()
    # page order: the second group moves above the first, its first two pages swap; the new page below joins Places, last
    sec = re.search(r"^  \{id:'photography'.*?^  \]\},", html, re.M | re.S).group(0)
    projs = re.findall(r"^    \{id:'([^']+)'(?:, group:'([^']+)')?", sec, re.M)
    groups = list(dict.fromkeys(g for _, g in projs)); grp = lambda g: [i for i, gg in projs if gg == g]
    pg.click('#secs [data-sid=photography]'); pg.click('#laybtn'); pg.wait_for_timeout(200)
    ok(pg.input_value('#page') == 'order|photography' and pg.get_attribute('#laybtn', 'aria-pressed') == 'true', 'Layout button')
    heads = lambda: pg.eval_on_selector_all('.tiles li.ghead b', 'bs => bs.map(b => b.textContent)')
    ok(heads() == groups, f'groups in menu order: {heads()} vs {groups}')
    pg.click('.tiles li[data-i="g1"] [data-a="up"]')
    ok(pg.evaluate('document.activeElement.dataset.a') == 'up' and heads()[:2] == [groups[1], groups[0]], 'a group moves up, focus follows')
    pg.click('.tiles li[data-i="0.0"] [data-a="right"]')
    ok(pg.locator('.add:not([hidden])').count() == 0, 'no add on page order')
    order = [groups[1], groups[0]] + groups[2:]
    ids_of = {g: grp(g) + (['test-page'] if g == 'Places' else []) for g in order}
    first = ids_of[groups[1]]; first[0], first[1] = first[1], first[0]
    want_order = [i for g in order for i in ids_of[g]]
    # a new page in Places, with one photo
    pg.click('#new'); pg.select_option('#nsec', 'photography'); pg.fill('#nname', 'Test Page'); pg.fill('#ngroup', 'Places')
    pg.fill('#ninfo', 'Somewhere · 01.01.2026'); pg.click('#newdlg .go')
    ok(pg.input_value('#page') == 'photography|test-page|' and pg.locator('.tiles li').count() == 0, 'the new page opens, empty')
    pg.set_input_files('#files', files=[{'name': 'IMG_8888.jpg', 'mimeType': 'image/jpeg',
                                         'buffer': open(os.path.join(ROOT, 'assets/home/soualem-9173.jpg'), 'rb').read()}])
    pg.wait_for_selector('.tiles li.new')
    pg.click('#save'); pg.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
    ok(pg.text_content('#errors') == '', 'save error: ' + pg.text_content('#errors'))

    fs = pg.evaluate("""async () => { const t = {}; for (const [k, v] of Object.entries(__fs.writes)) t[k] = typeof v === 'string' ? v : 'blob:' + v.size; return [t, __fs.removed]; }""")
    w, removed = fs
    want = [orig[1]] + orig[2:] + ['soualem-7777']
    line = re.search(r"^    \{id:'soualem'.*$", w.get('index.html', ''), re.M)
    ok(line and json.loads('[' + re.search(r'imgs:\[(.*?)\]', line.group(0)).group(1) + ']') == want, 'saved order')
    ok(line and f"th:'{orig[3]}'" in line.group(0), 'saved menu photo')
    ok(pg.evaluate(f"(async b => b && (await createImageBitmap(b)).width + 'x' + (await createImageBitmap(b)).height)(__fs.writes['assets/home/t/{orig[3]}.jpg'])") == '192x120', 'the crop is written as the 192x120 menu copy')
    ok(re.search(r'labels\.js\?v=[0-9a-f]{8}"', w.get('index.html', '')), 'labels.js cache-buster')
    ok(f'"{orig[0]}"' not in w.get('assets/home/labels.js', f'"{orig[0]}"'), 'removed photo loses its caption')
    recs = {r['id']: r for r in json.loads(w.get('data/photos.json', '[]'))}
    ok(orig[0] not in recs, 'removed photo leaves the archive')
    ok(recs.get(orig[1], {}).get('featured') is (orig[1] in want_sel), 'featured follows the photography selection')
    ok(recs.get(orig[1], {}).get('alt') == "Soualem's Fields, photo 1", 'alt renumbered, with the new name')
    ok(line and "name:'Soualem\\'s Fields'" in line.group(0), f'saved name: {line and line.group(0)[:90]}')
    new = recs.get('soualem-7777', {})
    ok(new.get('w') and new.get('thumb') == 'assets/archive/t/soualem-7777.jpg', f'new archive record {new}')
    ok(str(w.get('assets/home/soualem-7777.jpg', '')).startswith('blob:') and 'assets/archive/t/soualem-7777.jpg' in w, 'new pictures written')
    ok(f'assets/home/{orig[0]}.jpg' in removed, f'removed photo file deleted: {removed}')
    m = re.search(r'^const SELECTED = (\{.*\});$', w.get('index.html', ''), re.M)
    saved_sel = json.loads(m.group(1)) if m else {}
    ok(saved_sel.get('photography') == want_sel, f'photography selection saved: {str(saved_sel)[:120]}')
    ok(saved_sel.get('design') == des[1:] and saved_sel.get('workshops') == [], 'design selection saved, workshops left alone')
    ok(all(recs[i]['featured'] for i in want_sel if i in recs) and not recs.get(sel[0], {}).get('featured'), 'featured flags follow the selection')
    ok(f'assets/home/{sel[0]}.jpg' not in removed, 'taking a photo out of the selection deletes nothing')
    page_line = re.search(r"^    \{id:'test-page'.*$", w.get('index.html', ''), re.M)
    ok(page_line and page_line.group(0) == "    {id:'test-page', group:'Places', name:'Test Page', info:'Somewhere · 01.01.2026', imgs:[\"test-page-8888\"]},", f'new page line: {page_line and page_line.group(0)}')
    lines = w.get('index.html', '').split('\n')
    prev = page_line and next((l for l in reversed(lines[:lines.index(page_line.group(0))]) if l.startswith('    {id:')), '')  # a page with tabs spans several lines
    ok(prev and prev.startswith(f"    {{id:'{ids_of['Places'][-2]}'"), 'new page sits after the last Places page')
    ok(recs.get('test-page-8888', {}).get('alt') == 'Test Page, photo 1', 'new page photo in the archive')
    ok('assets/home/t/test-page-8888.jpg' in w and 'assets/home/test-page-8888.jpg' in w, 'new page photo and menu thumb written')
    saved_sec = re.search(r"^  \{id:'photography'.*?^  \]\},", w.get('index.html', ''), re.M | re.S)
    got = re.findall(r"^    \{id:'([^']+)'", saved_sec.group(0), re.M) if saved_sec else []
    ok(got == want_order, f'page order saved: {got}')
    ok(re.search(r"^  \{id:'design'.*?^  \]\},", w.get('index.html', ''), re.M | re.S).group(0) == re.search(r"^  \{id:'design'.*?^  \]\},", html, re.M | re.S).group(0), 'design order untouched')
    ok(not errs, f'page errors: {errs}')

    # an empty new page is not saved, and nothing is written
    pg2 = pg.context.browser.new_page(); pg2.add_init_script(FAKE_DIR); pg2.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg2.goto(B + 'tools/pages.html'); pg2.wait_for_selector('.tiles li')
    pg2.click('#new'); pg2.select_option('#nsec', 'workshops'); pg2.fill('#nname', 'Empty'); pg2.click('#newdlg .go'); pg2.click('#save')
    pg2.wait_for_function("document.getElementById('errors').textContent")
    ok('no photos' in pg2.text_content('#errors') and pg2.evaluate('Object.keys(__fs.writes).length') == 0, 'empty new page refused, nothing written')

    # a menu photo from a file: only its small menu copy is written; the page, its captions and the archive stay as they were
    pg3 = pg.context.browser.new_page(); pg3.add_init_script(FAKE_DIR); pg3.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg3.goto(B + 'tools/pages.html'); pg3.wait_for_selector('.tiles li'); pg3.select_option('#page', 'photography|foton-opening|'); pg3.wait_for_timeout(200)
    page_imgs = json.loads('[' + re.search(r"\{id:'foton-opening'.*?imgs:\[(.*?)\]", html).group(1) + ']')
    pg3.set_input_files('#thfile', files=[{'name': 'IMG_5555.jpg', 'mimeType': 'image/jpeg',
                                           'buffer': open(os.path.join(ROOT, 'assets/home/soualem-9173.jpg'), 'rb').read()}])
    pg3.wait_for_selector('#thnow:not([hidden])'); pg3.wait_for_selector('#cropdlg[open]'); pg3.click('#crop-x')
    ok(pg3.locator('.tiles li').count() == len(page_imgs) and pg3.locator('.tiles [data-a=th][aria-pressed=true]').count() == 0, 'menu-only photo is not a tile')
    pg3.click('#save'); pg3.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
    ok(pg3.text_content('#errors') == '', 'menu-only save error: ' + pg3.text_content('#errors'))
    w3 = pg3.evaluate("Object.fromEntries(Object.entries(__fs.writes).map(([k, v]) => [k, typeof v === 'string' ? v : 'blob:' + v.size]))")
    jl = re.search(r"^    \{id:'foton-opening'.*$", w3.get('index.html', ''), re.M)
    ok(jl and "th:'foton-opening-5555'" in jl.group(0) and json.loads('[' + re.search(r'imgs:\[(.*?)\]', jl.group(0)).group(1) + ']') == page_imgs, f'menu-only th saved, photos unchanged: {jl and jl.group(0)[:90]}')
    ok('assets/home/t/foton-opening-5555.jpg' in w3 and 'assets/home/foton-opening-5555.jpg' not in w3 and 'assets/archive/t/foton-opening-5555.jpg' not in w3, f'only the menu copy written: {sorted(w3)}')
    ok('foton-opening-5555' not in w3.get('data/photos.json', '') and 'foton-opening-5555' not in w3.get('assets/home/labels.js', ''), 'no archive record or caption')

    # a caption typed with " and \ keeps labels.js valid; a starred photo taken off its page leaves Selected work, the archive and the disk;
    # the old menu photo's small copy goes; a deleted page comes back with undo
    pg4 = pg.context.browser.new_page(); pg4.add_init_script(FAKE_DIR); pg4.route('**/__can-save', lambda r: r.fulfill(status=404))
    errs4 = []; pg4.on('pageerror', lambda e: errs4.append(str(e)))
    # the pages come from the site as it is now: one photography page holding a starred photo, and another to delete
    starred = json.loads(re.search(r'^const SELECTED = (\{.*\});$', html, re.M).group(1))['photography']
    menu = lambda l, ids: (re.search(r"th:'([^']+)'", l) or [None, ids[0]])[1]  # the menu shows th, else the first photo
    pages4 = [(m.group(1), json.loads('[' + m.group(2).replace("'", '"') + ']'), m.group(0)) for m in re.finditer(r"^    \{id:'([^']+)'.*?imgs:\[(.*?)\].*$", sec, re.M)]
    pid, ids4, line4 = next((i, ids, l) for i, ids, l in pages4 if any(x in starred for x in ids) and len(set(ids) - set(starred) - {menu(l, ids)}) >= 2)
    other = next(i for i, ids, l in pages4 if i != pid)
    star, old_th = next(x for x in ids4 if x in starred), menu(line4, ids4)
    pg4.goto(B + 'tools/pages.html'); pg4.wait_for_selector('.tiles li'); pg4.select_option('#page', f'photography|{pid}|'); pg4.wait_for_timeout(200)
    cap_i = next(n for n, i in enumerate(ids4) if i not in starred and i != old_th)
    th_i = next(n for n, i in enumerate(ids4) if i not in starred and i != old_th and n != cap_i)
    pg4.click(f'.tiles li[data-i="{cap_i}"] img'); pg4.wait_for_selector('#preview[open]')
    pg4.once('dialog', lambda d: d.accept('Live at "Casa" \\ night')); pg4.click('#pv-capbtn'); pg4.click('#pv-x')
    pg4.click(f'.tiles li[data-i="{th_i}"] [data-a="th"]'); pg4.wait_for_selector('#cropdlg[open]'); pg4.click('#crop-x')
    pg4.click(f'.tiles li[data-i="{ids4.index(star)}"] [data-a="x"]')
    pg4.select_option('#page', f'photography|{other}|'); pg4.wait_for_timeout(200)
    pg4.click('#editinfo'); pg4.once('dialog', lambda d: d.accept()); pg4.click('#delpage')
    ok(pg4.locator(f'#page option[value="photography|{other}|"]').count() == 0, 'deleted page leaves the list')
    pg4.click('#undo')
    ok(pg4.locator(f'#page option[value="photography|{other}|"]').count() == 1, 'undo brings a deleted page back')
    pg4.click('#save'); pg4.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
    ok(pg4.text_content('#errors') == '', 'caption/star save error: ' + pg4.text_content('#errors'))
    w4, removed4 = pg4.evaluate("""async () => { const t = {}; for (const [k, v] of Object.entries(__fs.writes)) t[k] = typeof v === 'string' ? v : 'blob'; return [t, __fs.removed]; }""")
    lab4 = w4.get('assets/home/labels.js', '')
    body = lab4[lab4.index('const LABELS = {') + 16:lab4.rindex('}')].strip().split('\n')
    ok(all(re.fullmatch(r'"[^"\\]+": "[^"\\]*",?', l) for l in body), 'labels.js stays valid with a typed " or \\')
    ok(f'"{ids4[cap_i]}": "Live at “Casa” / night"' in lab4, 'typed caption saved, quotes made safe')
    sel4 = json.loads(re.search(r'^const SELECTED = (\{.*\});$', w4.get('index.html', ''), re.M).group(1))
    ok(star not in sel4['photography'], f'removed starred photo leaves Selected work: {star}')
    ok(star not in {r['id'] for r in json.loads(w4.get('data/photos.json', '[]'))}, 'removed starred photo leaves the archive')
    ok(f'assets/home/{star}.jpg' in removed4, f'removed starred photo file deleted: {removed4}')
    ok(old_th == star or f'assets/home/t/{old_th}.jpg' in removed4, f'old menu photo small copy deleted: {removed4}')
    ok(f"    {{id:'{other}'," in w4.get('index.html', ''), 'undone page delete is not saved')
    ok(not errs4, f'page errors: {errs4}')

    # a new page deleted, then made again under the same name: it gets its own id, and Save keeps it (it used to crash)
    pg5 = pg.context.browser.new_page(); pg5.add_init_script(FAKE_DIR); pg5.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg5.goto(B + 'tools/pages.html'); pg5.wait_for_selector('.tiles li')
    def new_page():
        pg5.click('#new'); pg5.select_option('#nsec', 'photography'); pg5.fill('#nname', 'Zz Again'); pg5.fill('#ngroup', 'Places'); pg5.click('#newdlg .go')
        pg5.set_input_files('#files', files=[{'name': 'IMG_9999.jpg', 'mimeType': 'image/jpeg', 'buffer': open(os.path.join(ROOT, 'assets/home/soualem-9173.jpg'), 'rb').read()}])
        pg5.wait_for_selector('.tiles li.new')
    new_page(); pg5.click('#editinfo'); pg5.once('dialog', lambda d: d.accept()); pg5.click('#delpage')
    new_page()
    ok(pg5.input_value('#page') == 'photography|zz-again-2|', f'a deleted page id is not reused: {pg5.input_value("#page")}')
    pg5.click('#save'); pg5.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
    ok(pg5.text_content('#errors') == '', 'save after delete + same name: ' + pg5.text_content('#errors'))
    h5 = pg5.evaluate("typeof __fs.writes['index.html'] === 'string' ? __fs.writes['index.html'] : ''")
    ok("{id:'zz-again-2'," in h5 and "{id:'zz-again'," not in h5, 'only the new page is saved')

    # a new tab inside a page that has tabs: it saves as the page's last tab, the other tabs untouched
    pg6 = pg.context.browser.new_page(); pg6.add_init_script(FAKE_DIR); pg6.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg6.goto(B + 'tools/pages.html'); pg6.wait_for_selector('.tiles li')
    pg6.click('#new'); pg6.select_option('#nsec', 'photography')
    host = pg6.eval_on_selector('#nin', 'el => el.options[1]?.value || ""')
    ok(host, 'a photo page with tabs is offered under "inside page"')
    if host:
        pg6.select_option('#nin', host); ok(pg6.is_hidden('#ngrp'), 'a tab asks for no menu group')
        pg6.fill('#nname', 'Zz Tab'); pg6.fill('#ninfo', 'Night'); pg6.click('#newdlg .go')
        ok(pg6.input_value('#page') == f'photography|{host}|Zz Tab', f'the new tab opens: {pg6.input_value("#page")}')
        pg6.set_input_files('#files', files=[{'name': 'IMG_9998.jpg', 'mimeType': 'image/jpeg', 'buffer': open(os.path.join(ROOT, 'assets/home/soualem-9173.jpg'), 'rb').read()}])
        pg6.wait_for_selector('.tiles li.new')
        pg6.click('#save'); pg6.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
        ok(pg6.text_content('#errors') == '', 'save a new tab: ' + pg6.text_content('#errors'))
        h6 = pg6.evaluate("typeof __fs.writes['index.html'] === 'string' ? __fs.writes['index.html'] : ''")
        before = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
        w6 = pg6.evaluate('h => { const s = h.indexOf("const WORK = ") + 13; return new Function("return " + h.slice(s, h.indexOf("];\\n", s) + 1))(); }', h6) if h6 else []
        w0 = pg6.evaluate('h => { const s = h.indexOf("const WORK = ") + 13; return new Function("return " + h.slice(s, h.indexOf("];\\n", s) + 1))(); }', before)
        cats = lambda w: next(p for s in w for p in s['projects'] if p['id'] == host)['cats'] if w else []
        c6, c0 = cats(w6), cats(w0)
        ok(len(c6) == len(c0) + 1 and c6[:-1] == c0, 'the other tabs are untouched')
        ok(c6 and pg6.evaluate(f"!!__fs.writes['assets/home/t/{c6[-1]['imgs'][0]}.jpg']"), 'the new tab gets its small menu photo')
        ok(c6 and c6[-1]['name'] == 'Zz Tab' and c6[-1]['info'] == 'Night' and len(c6[-1]['imgs']) == 1 and c6[-1]['imgs'][0].startswith(host + '-'), f'the new tab is saved with its photo: {c6[-1] if c6 else None}')

    # hide: a photo leaves the page (and the archive) but stays in the editor and on disk; show brings it back at the end
    pg8 = pg.context.browser.new_page(); pg8.add_init_script(FAKE_DIR); pg8.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg8.goto(B + 'tools/pages.html'); pg8.wait_for_selector('.tiles li'); pg8.select_option('#page', 'photography|soualem|'); pg8.wait_for_timeout(200)
    pg8.click('.tiles li[data-i="0"] [data-a="hide"]'); pg8.click('.tiles li[data-i="0"] [data-a="hide"]')  # orig[0], then orig[1]
    ok(pg8.locator('.tiles li.hid').count() == 2 and 'hidden' in pg8.text_content('#counts'), 'hidden photos stay in the editor, dimmed')
    pg8.click('.tiles li.hid[data-h="1"] [data-a="show"]')  # orig[1] back, at the end
    pg8.click('#editinfo'); pg8.fill('#ibio', "Green house.\n\n  It's night.  "); pg8.click('#infodlg .go')
    pg8.click('#save'); pg8.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
    ok(pg8.text_content('#errors') == '', 'hide save error: ' + pg8.text_content('#errors'))
    h8, ph8, rm8 = pg8.evaluate("[__fs.writes['index.html'], __fs.writes['data/photos.json'], __fs.removed]")
    l8 = re.search(r"^    \{id:'soualem'.*$", h8 or '', re.M).group(0)
    ok(f'hid:["{orig[0]}"], imgs:' in l8 and json.loads('[' + re.search(r'imgs:\[(.*?)\]', l8).group(1) + ']') == orig[2:] + [orig[1]], f'hid saved before imgs, shown one last: {l8[:200]}')
    ok(", bio:'Green house.\\nIt\\'s night.', " in l8, f'bio saved after info, one paragraph per line: {l8[:240]}')
    r8 = {r['id']: r for r in json.loads(ph8)}
    ok(r8[orig[0]].get('hidden') is True and 'hidden' not in r8[orig[1]], 'the archive record is flagged hidden, the shown one is not')
    ok(not {f'assets/home/{orig[0]}.jpg', f'assets/archive/t/{orig[0]}.jpg'} & set(rm8), f'a hidden photo keeps its files: {rm8}')  # its small menu copy may go: the menu shows another

    # a page with tabs, opened as itself: → moves a tab, undo puts it back; a tab's menu photo is its own; Save writes both, nothing else
    pg7 = pg.context.browser.new_page(); pg7.add_init_script(FAKE_DIR); pg7.route('**/__can-save', lambda r: r.fulfill(status=404))
    pg7.goto(B + 'tools/pages.html'); pg7.wait_for_selector('.tiles li')
    main = pg7.eval_on_selector('#page', 'el => [...el.options].find((o, i, a) => o.value.startsWith("photography|") && a[i + 1]?.textContent.includes("↳"))?.value || ""')
    ok(main and '·' not in pg7.eval_on_selector('#page', f'el => el.querySelector(\'option[value="{main}"]\').textContent'), 'a page with tabs is listed by its name, its tabs under it (no "all tabs")')
    if main:
        sid, host, _ = main.split('|')
        before = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
        rd = 'h => { const s = h.indexOf("const WORK = ") + 13; return new Function("return " + h.slice(s, h.indexOf("];\\n", s) + 1))(); }'
        w0 = pg7.evaluate(rd, before); p0 = next(p for s in w0 for p in s['projects'] if p['id'] == host); names0 = [c['name'] for c in p0['cats']]
        # Layout: the tabs sit under their page; → moves one, undo puts it back
        pg7.click('#laybtn'); tabs = lambda: [n for n in (t.split(' · ')[0].replace('↳ ', '') for t in pg7.locator('.tiles li.tab .meta span').all_text_contents()) if n in names0]  # this page's series only
        ok(tabs() == names0, f'Layout shows the tabs under their page: {tabs()}')
        pg7.click(f'.tiles li.tab:has-text("{names0[0]}") [data-a="right"]'); ok(tabs()[:2] == [names0[1], names0[0]], f'Layout → moves a tab: {tabs()}')
        pg7.keyboard.press('Control+z'); ok(tabs() == names0, f'undo puts the tab back: {tabs()}')
        rooms = lambda: [t.replace('↳ ', '') for t in pg7.locator('.tiles li.tab .meta span').all_text_contents() if '·' not in t]
        r0 = rooms(); ok(r0 == [d[0] for s in w0 for p in s['projects'] if p.get('doors') for d in p['doors']], f"Layout shows L'Boulevard's rooms: {r0}")
        if r0:
            pg7.click(f'.tiles li.tab:has-text("{r0[0]}") [data-a="right"]'); ok(rooms()[:2] == [r0[1], r0[0]], f'→ moves a room: {rooms()}')
            pg7.keyboard.press('Control+z'); ok(rooms() == r0, f'undo puts the room back: {rooms()}')
        pg7.select_option('#page', main); pg7.wait_for_timeout(200)
        ok(pg7.locator('.tiles li').count() == len(names0) and pg7.is_hidden('label.add:not(#thadd)'), 'one tile per tab, no "add photos"')
        pg7.click('.tiles li[data-i="0"] [data-a="right"]')
        tiles = lambda: [t.split(' · ')[0].replace('↳ ', '') for t in pg7.locator('.tiles li .meta span').all_text_contents()]
        ok(tiles()[:2] == [names0[1], names0[0]], f'→ moves the first tab: {tiles()}')
        pg7.keyboard.press('Control+z'); ok(tiles() == names0, f'undo puts it back: {tiles()}')
        pg7.click('.tiles li[data-i="0"] [data-a="right"]')
        pg7.select_option('#page', f'{sid}|{host}|{names0[0]}'); pg7.wait_for_timeout(200)
        third = p0['cats'][0]['imgs'][2] if len(p0['cats'][0]['imgs']) > 2 else p0['cats'][0]['imgs'][-1]
        pg7.click(f'.tiles li[data-id="{third}"] [data-a="th"]'); pg7.wait_for_selector('#cropdlg[open]'); pg7.click('#crop-x')
        first = p0['cats'][0]['imgs'][0]
        pg7.click(f'.tiles li[data-id="{first}"] [data-a="pth"]'); pg7.wait_for_selector('#cropdlg[open]'); pg7.click('#crop-x')  # the page's menu photo, picked inside a series
        pg7.click('#save'); pg7.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
        ok(pg7.text_content('#errors') == '', 'save tab order + tab menu photo: ' + pg7.text_content('#errors'))
        h7 = pg7.evaluate("typeof __fs.writes['index.html'] === 'string' ? __fs.writes['index.html'] : ''")
        w7 = pg7.evaluate(rd, h7) if h7 else w0; p7 = next(p for s in w7 for p in s['projects'] if p['id'] == host)
        ok([c['name'] for c in p7['cats']] == [names0[1], names0[0], *names0[2:]], f'saved in the new order: {[c["name"] for c in p7["cats"]]}')
        t7 = next(c for c in p7['cats'] if c['name'] == names0[0])
        ok(t7.get('th') == third and p7.get('th') == first, f"the tab's menu photo is its own, the page's comes from its page button: {t7.get('th')} / {p7.get('th')}")
        ok([s for s in w7 if s['id'] != sid] == [s for s in w0 if s['id'] != sid], 'other sections untouched')
        ph7 = json.loads(pg7.evaluate("typeof __fs.writes['data/photos.json'] === 'string' ? __fs.writes['data/photos.json'] : '[]'"))
        alts = [r['alt'] for r in ph7 if r['id'] in {i for c in p7['cats'] for i in c['imgs']}]
        ok(alts and len(alts) == len(set(alts)), f'saving a tab numbers the photos across the whole page: {sorted(alts)}')

        # delete the whole page from "all tabs": its lines and its photos go, nothing else
        pg8 = pg.context.browser.new_page(); pg8.add_init_script(FAKE_DIR); pg8.route('**/__can-save', lambda r: r.fulfill(status=404))
        pg8.goto(B + 'tools/pages.html'); pg8.wait_for_selector('.tiles li'); pg8.select_option('#page', main); pg8.wait_for_timeout(200)
        pg8.click('#editinfo'); pg8.once('dialog', lambda d: d.accept()); pg8.click('#delpage')
        pg8.click('#save'); pg8.wait_for_function("document.getElementById('status').textContent === 'saved' || document.getElementById('errors').textContent")
        ok(pg8.text_content('#errors') == '', 'delete a page with tabs: ' + pg8.text_content('#errors'))
        h8 = pg8.evaluate("typeof __fs.writes['index.html'] === 'string' ? __fs.writes['index.html'] : ''")
        w8 = pg8.evaluate(rd, h8) if h8 else w0
        ok(not any(p['id'] == host for s in w8 for p in s['projects']) and "{name:" + repr(names0[0]).replace('"', "'") not in h8, 'the page and all its tab lines are gone')
        ok([p for s in w8 for p in s['projects']] == [p for s in w0 for p in s['projects'] if p['id'] != host], 'every other page unchanged')
        removed8 = pg8.evaluate('__fs.removed || []')
        ok(all(f'assets/home/{i}.jpg' in removed8 for c in p0['cats'] for i in c['imgs'] if f'"{i}"' not in h8 and f"'{i}'" not in h8), "the tabs' photos are removed")

print('FAILS:', FAILS or 'none')
sys.exit(1 if FAILS else 0)
