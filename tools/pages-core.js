// Page editor: the text edits behind tools/pages.html, kept pure so node can test them (tests/pages.test.mjs).
// Same formats as scripts/add_page.py: one WORK line per project, labels.js sorted, photos.json one record per line.
import { photosJson } from '../assets/archive/core.js';
export { photosJson };

export const readWork = html => {
  const start = html.indexOf('const WORK = ') + 13;
  return new Function('return ' + html.slice(start, html.indexOf('];\n', start) + 1))();
};

export const readLabels = js => Object.fromEntries([...js.matchAll(/^"([^"]+)": "([^"]*)"/gm)].map(m => [m[1], m[2]]));
export const writeLabels = (js, labels) => js.slice(0, js.indexOf('const LABELS = {')) + 'const LABELS = {\n'
  + Object.keys(labels).sort().map(k => `"${k}": "${labels[k]}"`).join(',\n') + '\n};\n';

// short content hash for the labels.js?v= cache-buster (FNV-1a)
export const version = text => { let h = 0x811c9dc5; for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x1000193) >>> 0; return h.toString(16).padStart(8, '0'); };

const list = ids => '[' + ids.map(i => JSON.stringify(i)).join(', ') + ']';
const q = s => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/** One page's photos (or one category's), its menu photo, name, subtitle and group, written back into index.html. th: an id sets it, null drops it (the menu then shows the first photo);
    with cat it is that tab's own menu photo. No imgs: the photos stay (a page with tabs keeps them in its tabs).
    hid: the hidden photos, kept in hid:[…] just before imgs, where the site never looks; [] drops the list.
    bio: a few lines shown under the heading, right after info (a line break is a new paragraph); '' drops it. */
export function editIndex(html, {proj, cat, imgs, hid, th, name, info, bio, group}){
  const lines = html.split('\n'), at = lines.findIndex(l => l.startsWith(`    {id:'${proj}',`));
  if (at < 0) throw new Error(`no WORK line for ${proj}`);
  const target = cat ? lines.findIndex((l, i) => i > at && l.includes(`{name:${q(cat)},`)) : at;
  if (target < 0) throw new Error(`no category ${cat} in ${proj}`);
  if (imgs) lines[target] = lines[target].replace(/imgs:\[[^\]]*\]/, 'imgs:' + list(imgs));
  if (hid) lines[target] = lines[target].replace(/\bhid:\[[^\]]*\], /, '').replace('imgs:[', (hid.length ? `hid:${list(hid)}, ` : '') + 'imgs:[');
  if (name) lines[at] = lines[at].replace(/\bname:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/, `name:${q(name)}`);  // the page's, not a category's (those come later)
  if (info !== undefined) lines[target] = lines[target].replace(/\binfo:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/, `info:${q(info)}`);
  if (group) lines[at] = lines[at].replace(/\bgroup:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/, `group:${q(group)}`);
  const t = cat ? target : at;
  if (bio !== undefined) { lines[t] = lines[t].replace(/, bio:'(?:[^'\\]|\\.)*'/, '');
    if (bio) lines[t] = lines[t].replace(/\binfo:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/, m => `${m}, bio:${q(bio).replace(/\n/g, '\\n')}`); }
  if (th === null) lines[t] = lines[t].replace(/\bth:'[^']*', /, '');
  else if (th) lines[t] = /\bth:'[^']*'/.test(lines[t]) ? lines[t].replace(/\bth:'[^']*'/, `th:${q(th)}`)
    : cat ? lines[t].replace(' imgs:[', ` th:${q(th)}, imgs:[`) : lines[t].replace(', info:', `, th:${q(th)}, info:`);
  return lines.join('\n');
}

export const bumpLabels = (html, labelsJs) => html.replace(/assets\/home\/labels\.js(\?v=\w+)?"/, `assets/home/labels.js?v=${version(labelsJs)}"`);

/** Archive records of a photo page: drop removed, add new ones, renumber alt, set featured; tags stay as they are. */
export function editPhotos(photos, {name, ids, removed = [], added = {}, featured = {}}){
  const gone = new Set(removed), out = photos.filter(r => !gone.has(r.id)), by = new Map(out.map(r => [r.id, r]));
  ids.forEach((id, n) => {
    let r = by.get(id);
    if (!r && added[id]) {
      const a = added[id];
      r = {id, title: null, image: `assets/home/${id}.jpg`, thumb: `assets/archive/t/${id}.jpg`, w: a.w, h: a.h, discipline: 'photography', genres: [],
        locationId: null, cityId: null, year: a.date ? +a.date.slice(0, 4) : null, date: a.date || null, eventIds: [], artistIds: [], clientId: null, featured: false, alt: ''};
      out.push(r); by.set(id, r);
    }
    if (!r) return;
    if (!r.alt || /, photo \d+$/.test(r.alt)) r.alt = `${name}, photo ${n + 1}`;  // a written description stays; only the generic one is renumbered
    if (id in featured) r.featured = featured[id];
  });
  return out;
}

export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** <page>-<number from the file name>, unique among taken ids. */
export function newId(page, fileName, taken){
  const base = `${page}-${slug(fileName.replace(/\.[^.]+$/, '').replace(/^[A-Za-z]+_/, '')) || 'photo'}`;
  let id = base; for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** Camera line from a JPG's own EXIF ("IMG_9173 · 17:44:53 · 1/100 s · f/5 · ISO 100") and its date, or null. */
export function cameraLine(buf, fileName){
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  for (let o = 2; o + 10 < v.byteLength;) {
    const m = v.getUint16(o), len = v.getUint16(o + 2);
    if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) return fromTiff(v, o + 10, fileName);
    if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) return null;
    o += 2 + len;
  }
  return null;
}
function fromTiff(v, t, fileName){
  const le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
  const ifd = off => {
    const tags = {}, n = u16(t + off);
    for (let i = 0; i < n; i++) {
      const e = t + off + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
      const at = (type === 2 && cnt > 4) || type === 5 ? t + u32(e + 8) : e + 8;
      tags[tag] = type === 2 ? String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + at, cnt)).replace(/\0.*$/, '')
        : type === 3 ? u16(at) : type === 4 ? u32(at) : type === 5 ? u32(at) / u32(at + 4) : null;
    }
    return tags;
  };
  const ex = ifd(u32(t + 4))[0x8769];
  if (!ex) return null;
  const e = ifd(ex), when = e[0x9003], sh = e[0x829A], f = e[0x829D], iso = e[0x8827];
  if (!when || !sh || !f || !iso) return null;
  const name = (fileName.match(/^[A-Za-z]+_?\d+/) || [fileName.replace(/\.[^.]+$/, '')])[0];
  return {date: when.slice(0, 10).replace(/:/g, '-'),
    label: `${name} · ${when.slice(11)} · ${sh < 1 ? `1/${Math.round(1 / sh)} s` : `${+sh.toPrecision(6)} s`} · f/${+f.toFixed(2)} · ISO ${iso}`};
}

// Selected work: one ordered list per section, SELECTED in index.html
export const readSelected = html => JSON.parse((html.match(/^const SELECTED = (\{.*\});$/m) || [, '{}'])[1]);
export const editSelected = (html, sel) => html.replace(/^const SELECTED = \{.*\};$/m,
  'const SELECTED = {' + Object.entries(sel).map(([k, ids]) => `${JSON.stringify(k)}: ${list(ids)}`).join(', ') + '};');
const images = p => p.imgs || (p.cats || []).flatMap(c => c.imgs);
/** What the site shows as a section's Selected work (same rules as picks() and sectionList() in index.html).
    Photography: its list, then photos ticked featured, else each page's menu photo.
    Other sections: its list, else every image, one per project before a second from any. */
export function selection(work, selected, photos, sid = 'photography'){
  const sec = work.find(s => s.id === sid), mine = selected[sid] || [];
  if (sid === 'photography') {
    const has = new Set(photos.map(p => p.id));
    const ids = [...mine, ...photos.filter(p => p.featured && !mine.includes(p.id)).map(p => p.id)].filter(id => has.has(id));
    return ids.length ? ids : sec.projects.filter(p => p.imgs).map(p => p.imgs.includes(p.th) ? p.th : p.imgs[0]);  // a menu-only photo is not a page photo
  }
  const ps = sec.projects.map(images).filter(l => l.length), all = [];
  for (let i = 0; ps.some(l => l[i]); i++) ps.forEach(l => l[i] && all.push(l[i]));
  const ids = mine.filter(id => all.includes(id));
  return ids.length ? ids : all;
}

/** A new page's WORK line: after the last page of its group, else at the end of its section. */
export function insertProject(html, sid, {id, group, name, info = '', poster}){
  const lines = html.split('\n'), sec = lines.findIndex(l => l.startsWith(`  {id:'${sid}',`));
  if (sec < 0) throw new Error(`no section ${sid}`);
  const end = lines.findIndex((l, i) => i > sec && /^  \]\},?$/.test(l)), starts = [];
  for (let i = sec + 1; i < end; i++) if (lines[i].startsWith('    {id:')) starts.push(i);
  const last = group ? starts.filter(i => lines[i].includes(`group:${q(group)}`)).pop() : undefined;
  const at = last === undefined ? end : starts.find(i => i > last) ?? end;  // past a page that spans several lines
  lines.splice(at, 0, `    {id:${q(id)}${group ? `, group:${q(group)}` : ''}, name:${q(name)}, info:${q(info)}${poster ? ', poster:true' : ''}, imgs:[]},`);
  return lines.join('\n');
}

/** A new category (tab) at the end of a page that already has some, as Personal project's C-01 … C-04. */
export function insertCat(html, proj, {name, info = ''}){
  const lines = html.split('\n'), at = lines.findIndex(l => l.startsWith(`    {id:'${proj}',`));
  if (at < 0 || !lines[at].includes('cats:[')) throw new Error(`no tabs in ${proj}`);
  const end = lines.findIndex((l, i) => i > at && l.endsWith(']}]},'));  // the page's last tab closes the page too
  lines[end] = lines[end].slice(0, -3) + ',';
  lines.splice(end + 1, 0, `      {name:${q(name)}, info:${q(info)}, imgs:[]}]},`);
  return lines.join('\n');
}

/** A page's tabs in the order asked for (one line each, the last one closes the page); names it leaves out keep their place after them. */
export function orderCats(html, proj, names){
  const lines = html.split('\n'), at = lines.findIndex(l => l.startsWith(`    {id:'${proj}',`));
  if (at < 0 || !lines[at].includes('cats:[')) return html;
  const end = lines.findIndex((l, i) => i > at && l.endsWith(']}]},'));
  const rank = l => { const r = names.findIndex(n => l.includes(`{name:${q(n)},`)); return r < 0 ? names.length : r; };
  const tabs = lines.slice(at + 1, end + 1).map(l => l.replace(/\]\}\]\},$/, ']},')).sort((a, b) => rank(a) - rank(b));
  tabs[tabs.length - 1] = tabs.at(-1).replace(/\]\},$/, ']}]},');
  lines.splice(at + 1, tabs.length, ...tabs);
  return lines.join('\n');
}

/** L'Boulevard's rooms in a new order: the doors list of that page (it may sit on the page's next line); same order, same text. */
export function orderDoors(html, proj, doors){
  return html.replace(new RegExp(`(\\{id:'${proj}',(?:(?!\\{id:)[\\s\\S])*?)doors:\\[\\[.*?\\]\\]`), (_, head) => head + 'doors:[' + doors.map(([n, d]) => `[${q(n)},${q(d)}]`).join(',') + ']');
}

/** A section's pages in the menu order asked for: the given ids first, any it leaves out after them as they were.
    A page may span several lines (L'Boulevard's doors, Personal project's categories); the menu groups by first appearance. */
export function orderProjects(html, sid, ids){
  const lines = html.split('\n'), sec = lines.findIndex(l => l.startsWith(`  {id:'${sid}',`));
  if (sec < 0) throw new Error(`no section ${sid}`);
  const end = lines.findIndex((l, i) => i > sec && /^  \]\},?$/.test(l)), starts = [];
  for (let i = sec + 1; i < end; i++) if (lines[i].startsWith('    {id:')) starts.push(i);
  if (!starts.length) return html;
  const rank = b => { const r = ids.indexOf(b[0].match(/^    \{id:'([^']+)'/)[1]); return r < 0 ? ids.length : r; };
  const pages = starts.map((s, k) => lines.slice(s, starts[k + 1] ?? end)).sort((a, b) => rank(a) - rank(b));
  lines.splice(starts[0], end - starts[0], ...pages.flat());
  return lines.join('\n');
}

/** Remove a project's WORK line(s) from a section in index.html. */
export function deleteProject(html, sid, proj){
  const lines = html.split('\n'), sec = lines.findIndex(l => l.startsWith(`  {id:'${sid}',`));
  if (sec < 0) throw new Error(`no section ${sid}`);
  const end = lines.findIndex((l, i) => i > sec && /^  \]\},?$/.test(l)), starts = [];
  for (let i = sec + 1; i < end; i++) if (lines[i].startsWith('    {id:')) starts.push(i);
  const k = starts.findIndex(i => lines[i].startsWith(`    {id:'${proj}',`));
  if (k < 0) return html;
  lines.splice(starts[k], (starts[k + 1] ?? end) - starts[k]);
  return lines.join('\n');
}

export const readSite = html => JSON.parse((html.match(/^const SITE = (\{.*\});$/m) || [, '{}'])[1]);
export const editSite = (html, site) => html.replace(
  /^const SITE = \{.*\};$/m,
  () => 'const SITE = ' + JSON.stringify(site).replace(/</g, '\\u003c') + ';'
);

export function renameSection(html, sid, name){
  const lines = html.split('\n'), at = lines.findIndex(l => l.startsWith(`  {id:'${sid}',`));
  if (at < 0) throw new Error(`no section ${sid}`);
  lines[at] = lines[at].replace(/\bname:(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/, `name:${q(name)}`);
  return lines.join('\n');
}

export function renameGroup(html, sid, oldGroup, newGroup){
  const lines = html.split('\n'), sec = lines.findIndex(l => l.startsWith(`  {id:'${sid}',`));
  if (sec < 0) throw new Error(`no section ${sid}`);
  const end = lines.findIndex((l, i) => i > sec && /^  \]\},?$/.test(l));
  const pat = new RegExp(`\\bgroup:${q(oldGroup).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  for (let i = sec + 1; i < end; i++) {
    if (lines[i].startsWith('    {id:')) lines[i] = lines[i].replace(pat, `group:${q(newGroup)}`);
  }
  return lines.join('\n');
}

export function renameCat(html, proj, oldName, newName){
  const lines = html.split('\n'), at = lines.findIndex(l => l.startsWith(`    {id:'${proj}',`));
  if (at < 0) throw new Error(`no WORK line for ${proj}`);
  const end = lines.findIndex((l, i) => i > at && l.endsWith(']}]},'));
  const stop = end < 0 ? at : end;
  const oldKey = `{name:${q(oldName)},`;
  for (let i = at; i <= stop; i++) {
    if (lines[i].includes(oldKey)) {
      lines[i] = lines[i].replace(oldKey, `{name:${q(newName)},`);
      return lines.join('\n');
    }
  }
  throw new Error(`no category ${oldName} in ${proj}`);
}
