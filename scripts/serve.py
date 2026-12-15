"""Local server for the site and its tools. Serves the folder like `python3 -m http.server`, and lets
tools/pages.html and tools/tag.html save into it (Chrome will not let a page pick a folder inside WSL).

    python3 scripts/serve.py [--edit] [port]   # this machine only; default port per copy: Portoflio 8026, -claude 8027, -agy 8028

Saving is a PUT / DELETE that must come from this server's own pages (Origin + the X-Skimart-Save header, which
another site cannot send without a preflight this server never grants), and only onto the files the tools write.
With --edit (or ?edit=1 on any page), HTML responses (outside /tools/) get a localhost-only click-to-edit overlay
injected in memory, and POST /__edit-html applies surgical text splices protected by a per-session token.
SKIMART_ROOT=<dir> serves another folder (tests/serve_test.py uses a copy).
"""
import http.server
import json
import os
import re
import secrets
import sys
import urllib.parse

ROOT = os.path.abspath(os.environ.get('SKIMART_ROOT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
PORTS = {'Portoflio-claude': 8027, 'Portoflio-agy': 8028}  # main folder: 8026; same map as tests/view.py
ROOT_REAL = os.path.realpath(ROOT)
args = [a for a in sys.argv[1:] if a != '--edit']
EDIT_MODE = '--edit' in sys.argv[1:]
PORT = int(args[0]) if args else PORTS.get(os.path.basename(os.path.normpath(ROOT)), 8026)
EDIT_TOKEN = secrets.token_hex(16)
WRITABLE = re.compile(r'(index\.html|assets/home/labels\.js|data/(photos|refs)\.json|assets/home/(t/)?[\w-]+\.jpg|assets/archive/t/[\w-]+\.jpg)')
HTML_EDITABLE = re.compile(r'^(index\.html|assets/boulevard/(index\.html|[A-Za-z0-9_-]+/index\.html))$')


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):  # the browser asks again every time: an old cached pages-core.js left the editor blank
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def _valid_origin(self):
        origin = self.headers.get('Origin')
        return origin in (None, f'http://localhost:{PORT}', f'http://127.0.0.1:{PORT}')

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == '/__can-save':  # the tools ask before choosing how to save
            self.send_response(204); self.end_headers(); return
        qs = urllib.parse.parse_qs(parsed.query)
        wants_edit = EDIT_MODE or '1' in qs.get('edit', [])
        is_nav = 'text/html' in self.headers.get('Accept', '') and self.headers.get('X-Skimart-Raw') != '1' and '1' not in qs.get('raw', [])
        if wants_edit and is_nav and not parsed.path.startswith('/tools/'):
            fs_path = self.translate_path(self.path)
            if os.path.isdir(fs_path):
                fs_path = os.path.join(fs_path, 'index.html')
            if fs_path.endswith('.html') and os.path.isfile(fs_path):
                try:
                    with open(fs_path, 'r', encoding='utf-8') as f:
                        html = f.read()
                    snippet = (
                        f'<meta name="skm-edit-token" content="{EDIT_TOKEN}">'
                        '<link rel="stylesheet" href="/tools/inline-edit.css">'
                        '<script type="module" src="/tools/inline-edit.js"></script>'
                    )
                    if '</body>' in html:
                        html = html.replace('</body>', snippet + '</body>', 1)
                    else:
                        html += snippet
                    body = html.encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.send_header('Content-Length', str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                except OSError:
                    pass
        super().do_GET()

    def target(self):
        """The file a save may touch, or None after answering 403."""
        if self.headers.get('X-Skimart-Save') != '1' or not self._valid_origin():
            self.send_error(403, 'saves only come from this server\'s own pages'); return None
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).lstrip('/')
        if not WRITABLE.fullmatch(path):
            self.send_error(403, 'not a file the tools write'); return None
        return os.path.join(ROOT, path)

    def do_PUT(self):
        p = self.target()
        if not p: return
        data = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if p.endswith('.html') and (b'skm-edit-token' in data or b'tools/inline-edit.js' in data):
            self.send_error(400, 'refused: edit overlay leaked into HTML'); return
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p + '.part', 'wb') as f: f.write(data)
        os.replace(p + '.part', p)  # a reader never sees half a file
        self.send_response(204); self.end_headers()

    def do_DELETE(self):
        p = self.target()
        if not p: return
        if os.path.exists(p): os.remove(p)
        self.send_response(204); self.end_headers()

    def do_POST(self):
        if urllib.parse.urlsplit(self.path).path != '/__edit-html':
            self.send_error(404); return
        if (
            self.headers.get('X-Skimart-Save') != '1'
            or self.headers.get('X-Skimart-Token') != EDIT_TOKEN
            or not self._valid_origin()
        ):
            self.send_error(403, 'invalid edit token or origin'); return
        try:
            length = int(self.headers.get('Content-Length', 0))
            payload = json.loads(self.rfile.read(length).decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            self.send_error(400, 'invalid JSON'); return
        rel = str(payload.get('path', '')).lstrip('/')
        old = payload.get('old')
        new = payload.get('new')
        if not HTML_EDITABLE.fullmatch(rel) or not isinstance(old, str) or not isinstance(new, str) or not old:
            self.send_error(403 if not HTML_EDITABLE.fullmatch(rel) else 400, 'invalid path or payload'); return
        full = os.path.realpath(os.path.join(ROOT_REAL, rel))
        if not (full == ROOT_REAL or full.startswith(ROOT_REAL + os.sep)) or not os.path.isfile(full):
            self.send_error(403, 'path outside root'); return
        with open(full, 'r', encoding='utf-8', newline='') as f:
            text = f.read()
        count = text.count(old)
        if count == 0:
            self.send_error(404, 'target text not found'); return
        if count > 1:
            self.send_error(409, 'ambiguous target text'); return
        updated = text.replace(old, new, 1)
        with open(full + '.part', 'w', encoding='utf-8', newline='') as f:
            f.write(updated)
        os.replace(full + '.part', full)
        self.send_response(204); self.end_headers()


if __name__ == '__main__':
    mode = ' [EDIT MODE]' if EDIT_MODE else ''
    print(f'serving {ROOT} at http://localhost:{PORT}/{mode}  (page editor: /tools/pages.html, tagging: /tools/tag.html)')
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
