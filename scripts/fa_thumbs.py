"""Small copies: one 600 px (long side) JPEG per photo in data/photos.json (w/h written back), and one 1000 px per poster in index.html.
Only makes thumbnails that are missing, so re-running after adding photos is cheap.

    ~/.cache/orbit-render/v/bin/python -I scripts/fa_thumbs.py      # Pillow lives in that Python
FA_DATA=<dir> reads/writes another data folder.
"""
import json
import os
import re

from PIL import Image, ImageOps

MAT = 44  # 41 px mat + the JPEG's soft edge
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get('FA_DATA') or os.path.join(ROOT, 'data')
path = os.path.join(DATA, 'photos.json')
photos = json.load(open(path, encoding='utf-8'))

def small(src, out, mat=False, side=600):
    """A copy of src at out, side px on its long side, unless it is there already."""
    if os.path.exists(out): return 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    if mat:  # the rooms print a 41 px cream mat into each file; the archive shows the photo only
        im = im.crop((MAT, MAT, im.width - MAT, im.height - MAT))
    im.thumbnail((side, side), Image.LANCZOS)
    im.save(out, 'JPEG', quality=82, optimize=True, progressive=True)
    return 1


made = 0
for p in photos:
    out = os.path.join(ROOT, p['thumb'])
    made += small(os.path.join(ROOT, p['image']), out, p['image'].startswith('assets/boulevard/'))
    p['w'], p['h'] = Image.open(out).size
# posters have no record: the home page and #design show their small copies in rows up to 450 px tall, so 1000 px keeps their text sharp on a 2x screen
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
for i in re.findall(r"""['"]([^'"]+)['"]""", ' '.join(re.findall(r'imgs:\[(.*?)\]', html))):
    made += small(os.path.join(ROOT, 'assets/home', i + '.jpg'), os.path.join(ROOT, 'assets/archive/t', i + '.jpg'), side=1000)

# same format as photosJson() in assets/archive/core.js: one record per line
with open(path, 'w', encoding='utf-8') as f:
    f.write('[\n' + ',\n'.join(json.dumps(p, ensure_ascii=False, separators=(',', ':')) for p in photos) + '\n]\n')
print(f'{made} thumbnails made, {len(photos)} sized')
