// Real pages for Google (spec docs/specs/2026-12-17-real-pages-for-google.md): Google ignores the part after '#',
// so each view of index.html also gets a real address: about/, <section>/, <section>/<project>/.
// Each page is a copy of index.html with its own title and meta tags; a <base> keeps every file loading,
// and the first script adds the view's '#' route, so the visitor sees the normal site on that view.
//   node scripts/static_pages.mjs            rewrites the pages + sitemap.xml (rerun after any index.html change)
//   node scripts/static_pages.mjs --check    exit 1 if a page or the sitemap is out of date (tests/static_pages.test.mjs)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NOTE = '<!-- Made by scripts/static_pages.mjs from index.html: do not edit, rerun the script. -->';
const LBV = ['assets/boulevard/', 'assets/boulevard/Movement/', 'assets/boulevard/Band/', 'assets/boulevard/Faces/'];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function data(html) {
  const site = JSON.parse(html.match(/^const SITE = (\{.*\});$/m)[1]);
  const w = html.match(/^const WORK = (\[[\s\S]*?\n\]);$/m)[1];
  const work = new Function(`return ${w}`)();  // our own index.html, not outside input
  const url = html.match(/<meta property="og:url" content="([^"]+)">/)[1];
  return {site, work, url};
}

export function views({site, work}) {
  const who = 'Mohamed Ghoujlami (SKIMART)', where = 'Casablanca, Morocco';
  const kind = {photography: 'Photographs', workshops: 'Workshop photographs'};
  const out = [{route: 'about', title: `About · ${who}`, desc: site.aboutBio}];
  for (const sec of work) {
    const ps = sec.projects.filter(p => !p.boulevard);  // L'Boulevard has its own real pages
    out.push({route: sec.id, title: `${sec.name} · ${who}`, desc: `${sec.name} by ${who}, ${where}: ${sec.projects.map(p => p.name).join(', ')}.`});
    for (const p of ps) {
      const info = (p.info || '').split(' · ').filter(x => x && x !== p.name).join(' · ');  // say each fact once
      const tabs = p.cats && !p.cats.some(c => info.includes(c.name)) ? ` (${p.cats.map(c => c.name).join(', ')})` : '';
      const head = `${p.name}${info ? ' · ' + info : ''}${tabs}`;
      out.push({route: `${sec.id}/${p.id}`, title: `${p.name} — ${sec.name} · ${who}`,
        desc: `${head}. ${kind[sec.id] || sec.name} by ${who}, ${head.includes('Casablanca') ? 'Morocco' : where}.`});
    }
  }
  return out;
}

const swap = (html, re, to) => { if (!re.test(html)) throw new Error('index.html has no ' + re); return html.replace(re, typeof to === 'function' ? to : () => to); };  // () =>: a '$' in a title stays a '$'

export function page(html, url, v) {
  const depth = v.route.split('/').length, href = url + v.route + '/', d = esc(v.desc), t = esc(v.title);
  html = swap(html, /^<!DOCTYPE html>\n/, `<!DOCTYPE html>\n${NOTE}\n`);
  html = swap(html, /<meta charset="utf-8">\n/, `<meta charset="utf-8">\n<base href="${'../'.repeat(depth)}">\n` +
    `<script>if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#${v.route}');</script>\n`);
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${t}</title>`);
  html = swap(html, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${d}">`);
  for (const k of ['og:title', 'twitter:title']) html = swap(html, new RegExp(`(<meta (?:property|name)="${k}" content=")[^"]*`), (m, a) => a + t);
  for (const k of ['og:description', 'twitter:description']) html = swap(html, new RegExp(`(<meta (?:property|name)="${k}" content=")[^"]*`), (m, a) => a + d);
  html = swap(html, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${href}">`);
  return swap(html, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${href}">`);
}

export function sitemap(url, vs) {
  const locs = ['', ...vs.map(v => v.route + '/'), ...LBV].map(p => `  <url><loc>${url}${p}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Made by scripts/static_pages.mjs: do not edit, rerun the script. -->\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.join('\n')}\n</urlset>\n`;
}

// pages this script made earlier (a project renamed or removed leaves one behind): every <dir>/[<sub>/]index.html with the NOTE
export function made(root = ROOT) {
  const out = [], mine = f => existsSync(join(root, f)) && readFileSync(join(root, f), 'utf8').startsWith(`<!DOCTYPE html>\n${NOTE}`);
  const dirs = d => readdirSync(join(root, d), {withFileTypes: true}).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => join(d, e.name));
  for (const d of dirs('')) for (const x of [d, ...dirs(d)]) if (mine(join(x, 'index.html'))) out.push(join(x, 'index.html'));
  return out;
}

export function build(root = ROOT) {
  const html = readFileSync(join(root, 'index.html'), 'utf8'), d = data(html), vs = views(d);
  const files = Object.fromEntries(vs.map(v => [join(v.route, 'index.html'), page(html, d.url, v)]));
  files['sitemap.xml'] = sitemap(d.url, vs);
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = build(), check = process.argv.includes('--check'), stale = [];
  for (const [f, s] of Object.entries(files)) {
    const p = join(ROOT, f), now = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (now === s) continue;
    if (check) { stale.push(f); continue; }
    mkdirSync(dirname(p), {recursive: true}); writeFileSync(p, s);
  }
  for (const f of made()) if (!(f in files)) { if (check) stale.push(f + ' (left over)'); else { rmSync(join(ROOT, f)); try { rmdirSync(dirname(join(ROOT, f))); } catch {} } }  // the folder goes only if empty
  if (check && stale.length) { console.error('Out of date, run node scripts/static_pages.mjs:\n  ' + stale.join('\n  ')); process.exit(1); }
  console.log(check ? 'up to date' : `${Object.keys(files).length} files written`);
}
