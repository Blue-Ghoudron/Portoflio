"""Make assets/home/pix.js: an 8-pixel-wide copy of every homepage photo, shown as colour blocks while the photo loads.

    ~/.cache/orbit-render/v/bin/python -I scripts/pix.py     # re-run after adding photos (add_page.py does not)
"""
import base64
import io
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
HOME = ROOT / 'assets' / 'home'
W = 8  # blocks across


def tiny(path):
    with Image.open(path) as im:
        im = im.convert('RGB')
        h = max(1, round(W * im.height / im.width))
        buf = io.BytesIO()
        im.resize((W, h), Image.BOX).quantize(16).save(buf, 'PNG', optimize=True)  # 16 colours: a third smaller, same look at block scale
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()


def main():
    rows = [f'"{p.stem}": "{tiny(p)}"' for p in sorted(HOME.glob('*.jpg')) if p.stem != 'me']
    out = HOME / 'pix.js'
    out.write_text('// colour blocks shown while each homepage photo loads (made by scripts/pix.py)\nconst PIX = {\n' + ',\n'.join(rows) + '\n};\n')
    assert out.read_text().count('data:image/png') == len(rows)
    print(f'{len(rows)} photos, {out.stat().st_size // 1024} KB -> {out.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
