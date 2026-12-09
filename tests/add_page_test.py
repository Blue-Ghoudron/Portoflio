"""scripts/add_page.py on a throwaway copy of the site (the real one is never written). A page is re-exported
without its starred photo and with a new menu photo: its "…" subtitle stays, the starred photo leaves Selected work
and the disk, and the old menu photo's small copy goes.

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
star, old_th = next(i for i in ids if i in starred), menu(line, ids)
new_th = next(i for i in ids if i not in starred and i != old_th)

tmp = tempfile.mkdtemp()
try:
    site, exp = os.path.join(tmp, 'site'), os.path.join(tmp, 'exp')
    shutil.copytree(ROOT, site, ignore=lambda d, names: [n for n in names if n in ('.git', 'out', 'screens') or (n == 'boulevard' and d.endswith('assets'))])
    # the subtitle in double quotes, as the editor or a hand edit can leave it
    p = os.path.join(site, 'index.html'); h = open(p, encoding='utf-8').read()
    h = h.replace(line, re.sub(r"""\binfo:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")""", '''info:"Seamen's Test · 01.01.2026"''', line))
    open(p, 'w', encoding='utf-8').write(h)
    os.makedirs(exp)
    for i in ids:  # IMG_<number>.jpg comes back as <page>-<number>, the same id
        if i != star: shutil.copy(os.path.join(ROOT, 'assets/home', i + '.jpg'), os.path.join(exp, 'IMG_' + i[len(pid) + 1:] + '.jpg'))
    r = subprocess.run([sys.executable, '-I', os.path.join(site, 'scripts/add_page.py'), exp, pid, '--th', new_th, '--originals', exp], capture_output=True, text=True)
    ok(r.returncode == 0, f'add_page.py failed: {r.stderr[-400:]}')

    h = open(p, encoding='utf-8').read()
    out = re.search(rf"^    \{{id:'{pid}'.*$", h, re.M).group(0)
    ok("info:'Seamen\\'s Test · 01.01.2026'" in out, f'"…" subtitle kept: {out[:160]}')
    saved = json.loads('[' + re.search(r'imgs:\[(.*?)\]', out).group(1) + ']')
    ok(sorted(saved) == sorted(i for i in ids if i != star), f'same ids, starred one out: {saved}')
    sel = json.loads(re.search(r'^const SELECTED = (\{.*\});$', h, re.M).group(1))
    ok(star not in sel['photography'] and len(sel['photography']) == len(starred) - 1, f'starred photo leaves Selected work: {star}')
    ok(not [f for f in (f'assets/home/{star}.jpg', f'assets/home/t/{star}.jpg', f'assets/archive/t/{star}.jpg') if os.path.exists(os.path.join(site, f))], 'starred photo files deleted')
    ok(star not in {x['id'] for x in json.load(open(os.path.join(site, 'data/photos.json'), encoding='utf-8'))}, 'starred photo leaves the archive')
    ok(f"th:'{new_th}'" in out and os.path.exists(os.path.join(site, f'assets/home/t/{new_th}.jpg')), 'new menu photo and its small copy')
    ok(old_th == star or not os.path.exists(os.path.join(site, f'assets/home/t/{old_th}.jpg')), f'old menu photo small copy deleted: {old_th}')
finally:
    shutil.rmtree(tmp)

print(f'{pid}: starred {star}, menu {old_th} -> {new_th}')
print('FAILS:', FAILS or 'none')
sys.exit(1 if FAILS else 0)
