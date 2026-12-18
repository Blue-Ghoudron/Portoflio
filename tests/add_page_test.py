"""scripts/add_page.py on a throwaway copy of the site (the real one is never written). A page is re-exported
without its starred photo: its "…" subtitle and its menu-only photo stay, the starred photo leaves Selected work and
the disk. Run again with a new menu photo: the menu-only photo's small copy goes.

    ~/.cache/orbit-render/v/bin/python -I tests/add_page_test.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILS = []
ok = lambda c, m: c or FAILS.append(m)

html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
starred = json.loads(re.search(r'^const SELECTED = (\{.*\});$', html, re.M).group(1))['photography']
sec = re.search(r"^  \{id:'photography'.*?^  \]\},", html, re.M | re.S).group(0)
menu = lambda line, ids: (re.search(r"th:'([^']+)'", line) or [None, ids[0]])[1]  # th, else the first photo
# a page whose photo ids survive a re-export (<page>-<number>), holding a starred photo and at least two others
pid, ids, line = next((m.group(1), ids, m.group(0)) for m in re.finditer(r"^    \{id:'([^']+)'.*?imgs:\[(.*?)\].*$", sec, re.M)
                      for ids in [json.loads('[' + m.group(2).replace("'", '"') + ']')]
                      if all(i.startswith(m.group(1) + '-') for i in ids) and any(i in starred for i in ids)
                      and len([i for i in ids if i not in starred and i != menu(m.group(0), ids)]) >= 2)
star, only = next(i for i in ids if i in starred), f'{pid}-menuonly'  # a menu photo from a file: a small copy, no full one
new_th = next(i for i in ids if i not in starred and i != menu(line, ids))
hide = next(i for i in ids if i not in starred and i not in (menu(line, ids), new_th))  # hidden in the editor, still in the export

tmp = tempfile.mkdtemp()
try:
    site, exp = os.path.join(tmp, 'site'), os.path.join(tmp, 'exp')
    shutil.copytree(ROOT, site, ignore=lambda d, names: [n for n in names if n in ('.git', 'out', 'screens') or (n == 'boulevard' and d.endswith('assets'))])
    # the subtitle in double quotes, as the editor or a hand edit can leave it; the menu photo a menu-only one
    p = os.path.join(site, 'index.html'); h = open(p, encoding='utf-8').read()
    l2 = re.sub(r"""\binfo:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")""", '''info:"Seamen's Test · 01.01.2026"''', line)
    l2 = re.sub(r"th:'[^']*'", f"th:'{only}'", l2) if "th:'" in l2 else l2.replace(', info:', f", th:'{only}', info:", 1)
    l2 = re.sub(r'imgs:\[.*?\]', lambda m: f'hid:["{hide}"], imgs:' + json.dumps([i for i in ids if i != hide]).replace('","', '", "'), l2)
    l2 = re.sub(r"(\binfo:\"[^\"]*\")", lambda m: m.group(1) + ", bio:'Line one.\\nIt\\'s line two.'", l2)
    open(p, 'w', encoding='utf-8').write(h.replace(line, l2))
    shutil.copy(os.path.join(site, 'assets/home/t', new_th + '.jpg') if os.path.exists(os.path.join(site, 'assets/home/t', new_th + '.jpg'))
                else os.path.join(site, 'assets/archive/t', new_th + '.jpg'), os.path.join(site, 'assets/home/t', only + '.jpg'))
    os.makedirs(exp)
    for i in ids:  # IMG_<number>.jpg comes back as <page>-<number>, the same id
        if i != star: shutil.copy(os.path.join(ROOT, 'assets/home', i + '.jpg'), os.path.join(exp, 'IMG_' + i[len(pid) + 1:] + '.jpg'))
    run = lambda *more: subprocess.run([sys.executable, '-I', os.path.join(site, 'scripts/add_page.py'), exp, pid, '--originals', exp, *more], capture_output=True, text=True)
    r = run()
    ok(r.returncode == 0, f'add_page.py with a menu-only photo failed: {r.stderr[-400:]}')
    ok(f"th:'{only}'" in open(p, encoding='utf-8').read(), 'menu-only photo kept when re-run')
    r = run('--th', new_th)
    ok(r.returncode == 0, f'add_page.py --th failed: {r.stderr[-400:]}')

    h = open(p, encoding='utf-8').read()
    out = re.search(rf"^    \{{id:'{pid}'.*$", h, re.M).group(0)
    ok("info:'Seamen\\'s Test · 01.01.2026'" in out, f'"…" subtitle kept: {out[:160]}')
    saved = json.loads('[' + re.search(r'imgs:\[(.*?)\]', out).group(1) + ']')
    ok(sorted(saved) == sorted(i for i in ids if i not in (star, hide)), f'same ids, starred and hidden ones out: {saved}')
    ok(", bio:'Line one.\\nIt\\'s line two.', " in out, f'bio kept as written: {out[:260]}')
    ok(f'hid:["{hide}"], imgs:' in out and os.path.exists(os.path.join(site, f'assets/home/{hide}.jpg')), f'a hidden photo stays hidden, its file kept: {out[:200]}')
    sel = json.loads(re.search(r'^const SELECTED = (\{.*\});$', h, re.M).group(1))
    ok(star not in sel['photography'] and len(sel['photography']) == len(starred) - 1, f'starred photo leaves Selected work: {star}')
    ok(not [f for f in (f'assets/home/{star}.jpg', f'assets/home/t/{star}.jpg', f'assets/archive/t/{star}.jpg') if os.path.exists(os.path.join(site, f))], 'starred photo files deleted')
    ok(star not in {x['id'] for x in json.load(open(os.path.join(site, 'data/photos.json'), encoding='utf-8'))}, 'starred photo leaves the archive')
    ok(f"th:'{new_th}'" in out and os.path.exists(os.path.join(site, f'assets/home/t/{new_th}.jpg')), 'new menu photo and its small copy')
    ok(not os.path.exists(os.path.join(site, f'assets/home/t/{only}.jpg')), 'old menu-only photo small copy deleted')

    # a new page in a group whose last page has tabs lands after that page's tabs, not inside them
    # (tabs closed on their own line or inline, the page last in the section or followed by another group's page)
    end = h.index('\n  ]},', h.index("  {id:'photography'")) + 1
    for close in ("      {name:'A', info:'', imgs:[]},\n    ]},\n", "      {name:'A', info:'', imgs:[]}]},\n"):
        block = "    {id:'tt1', group:'Tabtest', name:'T', info:'', cats:[\n" + close
        for after in ('', "    {id:'tt2', group:'Other', name:'O', info:'', imgs:[]},\n"):
            open(p, 'w', encoding='utf-8').write(h[:end] + block + after + h[end:])
            r = subprocess.run([sys.executable, '-I', os.path.join(site, 'scripts/add_page.py'), exp, 'newtabtest', '--group', 'Tabtest', '--originals', exp], capture_output=True, text=True)
            ok(r.returncode == 0 and block + "    {id:'newtabtest'" in open(p, encoding='utf-8').read(), f'new page lands after a tabbed page ({close.strip()[-6:]!r}, last in section: {not after}): {r.stderr[-300:]}')
    open(p, 'w', encoding='utf-8').write(h)

    # refused before anything is written: a poster page's id, and the same file name twice with different pictures
    poster = re.search(r"^    \{id:'([^']+)',[^\n]*\bposter:true, imgs:\[", h, re.M).group(1)
    r = subprocess.run([sys.executable, '-I', os.path.join(site, 'scripts/add_page.py'), exp, poster, '--originals', exp], capture_output=True, text=True)
    ok(r.returncode != 0 and open(p, encoding='utf-8').read() == h, f'poster page {poster} refused, nothing written')
    os.makedirs(os.path.join(exp, 'Picks')); shutil.copy(os.path.join(ROOT, 'assets/home', star + '.jpg'), os.path.join(exp, 'Picks', 'IMG_' + new_th[len(pid) + 1:] + '.jpg'))
    r = run()
    ok(r.returncode != 0 and open(p, encoding='utf-8').read() == h, 'the same file name twice refused, nothing written')
finally:
    shutil.rmtree(tmp)

print(f'{pid}: starred {star}, menu {only} -> {new_th}')
print('FAILS:', FAILS or 'none')
sys.exit(1 if FAILS else 0)
