// Page editor: arrange a page's photos by hand, then save straight into the site folder (Chrome/Edge).
// The text edits live in pages-core.js; this file is the page and the file writing.
import { readWork, readLabels, writeLabels, editIndex, bumpLabels, editPhotos, photosJson, newId, cameraLine, readSelected, editSelected, selection, insertProject, insertCat, orderCats, orderDoors, orderProjects, deleteProject, slug, readSite, editSite } from './pages-core.js?v=7';  // ?v: Edge kept an old copy cached (serve.py now says no-cache)

const $ = s => document.querySelector(s), tiles = $('.tiles');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
// edits: page key -> working copy {sid, p, cat, imgs, th, orig, touched}, 'selected|<section>' -> its Selected work, 'order|<section>' -> its page order; added: new id -> its pictures and camera line
let WORK, labels, photos, picked, site = {}, siteMode = false, siteDirty = false, edits = new Map(), added = {}, labelEdits = {}, deletedPages = [], dir = null, dirty = false, undoStack = [], pvAt = 0, crops = {}, crop;  // crops: id -> its cropped menu copy {blob, url}; crop: the one being cropped

function snapshot(){
  const snap = {key: $('#page').value, deleted: deletedPages.length, labelEdits: {...labelEdits}, tabs: WORK.flatMap(s => s.projects.filter(p => p.cats || p.doors).map(p => [p, [...(p.cats || p.doors)]])), entries: [...edits.entries()].map(([k, v]) => [k, {
    ...v, imgs: v.imgs ? [...v.imgs] : undefined, hid: v.hid ? [...v.hid] : undefined, groups: v.groups ? v.groups.map(g => ({...g, ids: [...g.ids]})) : undefined,
    pName: v.p?.name, pInfo: v.info, pGroup: v.group
  }])};
  undoStack.push(snap); if (undoStack.length > 40) undoStack.shift();
  syncBar();
}
function syncBar(){ $('#undo').disabled = !undoStack.length; $('#discard').hidden = !dirty; }
function doUndo(){
  const snap = undoStack.pop(); if (!snap) return;
  labelEdits = {...snap.labelEdits};
  snap.tabs.forEach(([p, cs]) => { const l = p.cats || p.doors; l.splice(0, l.length, ...cs); });
  while (deletedPages.length > snap.deleted) { const d = deletedPages.pop(); WORK.find(s => s.id === d.sid).projects.splice(d.at, 0, d.p); }  // a deleted page comes back
  for (const [k, s] of snap.entries) {
    const cur = edits.get(k) ?? (edits.set(k, s), s);
    if (s.imgs) cur.imgs = s.imgs;
    if (s.hid) cur.hid = s.hid;
    if (s.groups) cur.groups = s.groups;
    cur.th = s.th; cur.touched = s.touched; cur.info = s.pInfo; cur.bio = s.bio; cur.group = s.pGroup;
    if (cur.p) {
      if (s.pName !== undefined) cur.p.name = s.pName;
      if (s.pGroup !== undefined) cur.p.group = s.pGroup;
    }
  }
  dirty = deletedPages.length > 0 || Object.keys(labelEdits).length > 0 || [...edits.values()].some(e => e.touched);
  options(snap.key);
  $('#status').textContent = dirty ? 'undone (unsaved changes)' : 'undone';
  syncBar(); draw();
  if ($('#preview').open) { const e = page(); if (!e.imgs?.length) $('#preview').close(); else openPreview(Math.min(pvAt, e.imgs.length - 1)); }
}

async function load(){
  const get = (f, raw = false) => fetch('../' + f, {cache: 'no-store', headers: raw ? {'X-Skimart-Raw': '1'} : {}}).then(r => r.text()), keep = $('#page').value;
  const [html, lab, ph] = await Promise.all([get('index.html', true), get('assets/home/labels.js'), get('data/photos.json')]);
  WORK = readWork(html); labels = readLabels(lab); photos = JSON.parse(ph); const sel = readSelected(html); picked = Object.fromEntries(WORK.map(s => [s.id, selection(WORK, sel, photos, s.id)]));
  site = readSite(html); siteDirty = false;
  edits = new Map(); added = {}; crops = {}; labelEdits = {}; deletedPages = []; dirty = false; undoStack = []; syncBar();
  options(keep);  // else that section's Selected work
}

// the list holds one section: its pages, one group per menu group, in menu order; Selected work and Layout are its buttons
// (hidden options, so the closed list still names them). k: the page to show; its section's list is built around it
function options(k = $('#page').value){
  const [a, b] = k.split('|'), s = WORK.find(x => x.id === a) || WORK.find(x => x.id === b) || WORK[0];
  $('#page').innerHTML = `<option value="selected|${s.id}" hidden>Selected work · ${esc(s.name)}</option><option value="order|${s.id}" hidden>Layout · ${esc(s.name)}</option>`
    + [...new Set(s.projects.map(p => p.group))].map(g => `<optgroup label="${esc(g || s.name)}">${s.projects.filter(p => p.group === g && !p.boulevard).flatMap(p => p.cats
    ? [`<option value="${s.id}|${p.id}|">${esc(p.name)}</option>`, ...p.cats.map(c => `<option value="${s.id}|${p.id}|${esc(c.name)}">\u00a0\u00a0↳ ${esc(c.name)}</option>`)]
    : [`<option value="${s.id}|${p.id}|">${esc(p.name)}</option>`]).join('')}</optgroup>`).join('');
  $('#page').value = [...$('#page').options].some(o => o.value === k) ? k : `selected|${s.id}`;
  $('#secs').innerHTML = WORK.map(x => `<button type="button" data-sid="${x.id}" aria-pressed="${x === s}">${esc(x.name)}</button>`).join('');
}
const secOf = () => { const [a, b] = $('#page').value.split('|'); return a === 'selected' || a === 'order' ? b : a; };
$('#secs').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { siteMode = false; options(`${$('#page').value.startsWith('order|') ? 'order' : 'selected'}|${b.dataset.sid}`); draw(); } });
$('#selbtn').addEventListener('click', () => { siteMode = false; options(`selected|${secOf()}`); draw(); });
$('#laybtn').addEventListener('click', () => { siteMode = false; options(`order|${secOf()}`); draw(); });
$('#sitebtn').addEventListener('click', () => { siteMode = true; draw(); });

// a new page: it exists in this editor until saved, which needs at least one photo
const grouped = sid => WORK.find(s => s.id === sid).projects.some(p => p.group);
const groupField = () => { const sid = $('#nsec').value, keep = $('#nin').value, tabbed = WORK.find(s => s.id === sid).projects.filter(p => p.cats);
  $('#nin').innerHTML = '<option value="">none: a new page</option>' + tabbed.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  if (tabbed.some(p => p.id === keep)) $('#nin').value = keep;
  const g = grouped(sid) && !$('#nin').value;  // a tab sits inside its page, so it has no menu group of its own
  $('#ngrp').hidden = !g; $('#ngroup').required = g;
  $('#groups').innerHTML = [...new Set(WORK.find(s => s.id === sid).projects.map(p => p.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join(''); };
$('#new').addEventListener('click', () => {
  $('#newform').reset();
  $('#nsec').innerHTML = WORK.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); $('#nsec').value = page().sid || 'photography';
  $('#nerr').textContent = ''; groupField(); $('#newdlg').showModal();
});
$('#nsec').addEventListener('change', groupField); $('#nin').addEventListener('change', groupField);
$('#newform').addEventListener('submit', ev => {
  if (ev.submitter?.value !== 'ok') return;
  const sec = WORK.find(s => s.id === $('#nsec').value), name = $('#nname').value.trim(), group = grouped(sec.id) ? $('#ngroup').value.trim() : '';
  const inside = sec.projects.find(p => p.cats && p.id === $('#nin').value);
  if (inside) {  // a new tab: a heading and its photos inside the page (#section/page/<tab>)
    const err = !name || name.includes('|') ? 'a name, please (no |)' : inside.cats.some(c => key(c.name) === key(name)) ? `"${inside.name}" already has a tab called ${name}` : '';
    if (err) { ev.preventDefault(); $('#nerr').textContent = err; return; }
    inside.cats.push({name, info: $('#ninfo').value.trim(), imgs: [], fresh: true});
    options(`${sec.id}|${inside.id}|${name}`); change();
    $('#status').textContent = 'new tab: add its photos, then save'; return;
  }
  const taken = new Set([...WORK.flatMap(s => [s.id, ...s.projects.map(p => p.id)]), ...deletedPages.map(d => d.id)]);  // a deleted page's id is not reused: Save removes it, Undo brings it back
  let id = slug(name) || 'page'; for (let n = 2; taken.has(id); n++) id = `${slug(name) || 'page'}-${n}`;
  if (!name || (grouped(sec.id) && !group)) { ev.preventDefault(); $('#nerr').textContent = 'a name' + (grouped(sec.id) ? ' and a menu group' : '') + ', please'; return; }
  sec.projects.push({id, ...(group && {group}), name, info: $('#ninfo').value.trim(), ...(sec.projects.every(p => p.poster) && {poster: true}), imgs: [], fresh: true});
  const o = edits.get('order|' + sec.id), g = group || undefined;  // a page order already open: the new page joins its group, last
  if (o) (o.groups.find(x => x.name === g) || o.groups[o.groups.push({name: g, ids: []}) - 1]).ids.push(id);
  options(`${sec.id}|${id}|`); change();
  $('#status').textContent = 'new page: add its photos, then save';
});

// Selected work: an ordered list of photos from any page; × takes one out of it, nothing is deleted
const chosen = sid => { const k = 'selected|' + sid;
  if (!edits.has(k)) edits.set(k, {selected: true, sid, p: {name: 'Selected work'}, imgs: [...picked[sid]], orig: [...picked[sid]], touched: false});
  return edits.get(k); };
const owner = id => WORK.flatMap(s => s.projects).find(p => (p.imgs || (p.cats || []).flatMap(c => c.imgs)).includes(id))?.name;

// page order (Layout): a section's pages in their menu groups, a page's series (or L'Boulevard's rooms) right of it, as the menu shows them; ← → moves a page inside its group, ↑ ↓ a whole group
const series = p => p.cats ? p.cats.map(c => ({name: c.name, th: c.th || c.imgs[0], n: c.imgs.length})) : (p.doors || []).map(([name, dir]) => ({name, th: `boulevard-${dir.toLowerCase()}`}));  // a room has no photo count: the exhibition keeps its own
const ordering = sid => { const k = 'order|' + sid, ps = WORK.find(s => s.id === sid).projects;
  if (!edits.has(k)) edits.set(k, {order: true, sid, p: {}, groups: [...new Set(ps.map(p => p.group))].map(g => ({name: g, ids: ps.filter(p => p.group === g).map(p => p.id)})), touched: false});
  return edits.get(k); };

function page(k = $('#page').value){
  if (k.startsWith('selected|')) return chosen(k.slice(9));
  if (k.startsWith('order|')) return ordering(k.slice(6));
  if (!edits.has(k)) {
    const [sid, pid, cat] = k.split('|'), p = WORK.find(s => s.id === sid).projects.find(x => x.id === pid);
    const catObj = cat ? p.cats.find(c => c.name === cat) : null;
    // a page with tabs, opened as itself: its tabs (order, which one gives the menu photo), name, line and menu photo; its photos stay in the tabs
    if (p.cats && !catObj) { edits.set(k, {sid, p, main: true, th: p.th, origTh: p.th, info: p.info || '', origInfo: p.info || '', bio: p.bio || '', origBio: p.bio || '', group: p.group, origGroup: p.group, orig: p.cats.flatMap(c => [...c.imgs, ...(c.hid || []), ...(c.th ? [c.th] : [])]), touched: false}); return edits.get(k); }
    const imgs = catObj ? catObj.imgs : p.imgs, th = catObj ? catObj.th : p.th, hid = (catObj || p).hid || [];  // a tab has its own menu photo
    edits.set(k, {sid, p, cat: cat || undefined, imgs: [...imgs], hid: [...hid], th, origTh: th, info: catObj ? (catObj.info || '') : (p.info || ''), origInfo: catObj ? (catObj.info || '') : (p.info || ''), bio: (catObj || p).bio || '', origBio: (catObj || p).bio || '', group: p.group, origGroup: p.group, orig: [...imgs, ...hid], touched: false});
  }
  return edits.get(k);
}

const rec = id => photos.find(r => r.id === id);
const isFeatured = (id, sid) => chosen(sid).imgs.includes(id);
const captionOf = id => (id in labelEdits) ? labelEdits[id] : (added[id]?.label ?? labels[id] ?? '');
const src = id => added[id] ? added[id].url : rec(id) ? '../' + rec(id).thumb : `../assets/home/${id}.jpg`;
const fullSrc = id => added[id] ? added[id].url : rec(id) ? '../' + rec(id).image : `../assets/home/${id}.jpg`;
const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');  // a tab's address, as tabId in index.html (it keeps a dash at either end)
const liveHref = e => e.order ? '../' : e.selected ? `../#${e.sid}` : `../#${e.sid}/${e.p.id}${e.cat ? '/' + key(e.cat) : ''}`;

const SITE_GROUPS = [
  ['Sidebar', [
    ['brand', 'Logo'], ['tagline', 'Tagline'], ['portfolioHeading', 'Portfolio heading'],
    ['navAbout', 'About link'], ['navEmail', 'Email link'], ['navInstagram', 'Instagram link'], ['navTheme', 'Theme button']
  ]],
  ['Homepage', [
    ['homeName', 'Name (multi-line)', true], ['homeRoles', 'Roles'], ['homeCity', 'City'],
    ['homeBio', 'Intro bio', true], ['homeAboutCta', 'About link'], ['lbvKicker', 'Exhibition kicker'], ['lbvTitle', 'Exhibition title'],
    ['lbvMeta', 'Exhibition meta line'], ['lbvCta', 'Exhibition CTA'],
    ['indexTitle', 'Index heading'], ['indexSub', 'Index subtitle']
  ]],
  ['About', [
    ['aboutHeading', 'Heading'], ['aboutInfo', 'Subtitle'], ['aboutBig', 'Big quote (multi-line)', true],
    ['aboutBio', 'Bio paragraph', true],
    ['aboutPhotoLabel', 'Photography label'], ['aboutPhotoText', 'Photography text'],
    ['aboutDesignLabel', 'Design label'], ['aboutDesignText', 'Design text'],
    ['aboutAvailLabel', 'Availability label'], ['aboutAvailText', 'Availability text'],
    ['aboutInqLabel', 'Bookings label'], ['aboutInqText', 'Bookings text'],
    ['aboutPrintsLabel', 'Prints & PDF label'], ['aboutPrintsText', 'Prints & PDF text'],
    ['aboutSelectedLabel', 'Selected label'], ['aboutSelectedText', 'Selected credits (multi-line)', true],
    ['aboutContactLabel', 'Contact label'], ['aboutEmail', 'Email address'],
    ['aboutInstagramLabel', 'Instagram label'], ['aboutInstagramUrl', 'Instagram URL']
  ]]
];

function drawSiteForm(){
  const sf = $('#siteform');
  sf.innerHTML = SITE_GROUPS.map(([legend, fields]) => `<fieldset><legend>${esc(legend)}</legend>${fields.map(([k, label, multi]) =>
    `<label>${esc(label)}${multi
      ? `<textarea data-site-key="${esc(k)}">${esc(site[k] ?? '')}</textarea>`
      : `<input type="text" data-site-key="${esc(k)}" value="${esc(site[k] ?? '')}">`}</label>`).join('')}</fieldset>`).join('');
  sf.oninput = ev => {
    const k = ev.target.dataset.siteKey;
    if (!k) return;
    site[k] = ev.target.value;
    siteDirty = true; dirty = true;
    $('#status').textContent = 'unsaved changes';
    syncBar();
  };
}

function draw(focus){
  $('#sitebtn').setAttribute('aria-pressed', siteMode);
  if (siteMode) {
    $('#selbtn').setAttribute('aria-pressed', false); $('#laybtn').setAttribute('aria-pressed', false);
    $('#thadd').hidden = $('#rename').hidden = $('#editinfo').hidden = $('.add').hidden = $('#thnone').hidden = $('#thnow').hidden = true;
    tiles.hidden = true; $('.subbar').hidden = true; $('#siteform').hidden = false;
    $('#open').href = '../';
    $('#counts').textContent = 'Sidebar · Homepage · About';
    syncBar();
    drawSiteForm();
    return;
  }
  tiles.hidden = false; $('.subbar').hidden = false; $('#siteform').hidden = true;
  const e = page(), photo = !e.p.poster && !e.selected, th = e.th || e.imgs?.[0];
  $('#selbtn').setAttribute('aria-pressed', !!e.selected); $('#laybtn').setAttribute('aria-pressed', !!e.order);
  $('#thadd').hidden = $('#rename').hidden = $('#editinfo').hidden = !!(e.selected || e.order); $('.add').hidden = !!(e.selected || e.order || e.main);  // photos go into a tab
  $('#open').href = liveHref(e);
  const tabTh = c => c.th || c.imgs[0];
  $('#counts').textContent = e.main ? `${e.p.cats.length} tabs · ${e.p.cats.reduce((n, c) => n + c.imgs.length, 0)} photos` : e.order ? `${e.groups.reduce((n, g) => n + g.ids.length, 0)} pages · ${e.groups.length} group${e.groups.length === 1 ? '' : 's'}`
    : e.selected ? `${e.imgs.length} selected · ${Math.min(6, e.imgs.length)} on Home`
    : `${e.imgs.length} ${e.p.poster ? 'poster' : 'photo'}${e.imgs.length === 1 ? '' : 's'} · ${e.imgs.filter(id => isFeatured(id, e.sid)).length} ★${e.hid.length ? ` · ${e.hid.length} hidden` : ''}`;
  syncBar();
  const mth = e.main ? e.th || e.p.cats[0].imgs[0] : th;  // what the menu shows, as index.html's item()
  $('#thnone').hidden = !e.main; $('#thnone').setAttribute('aria-pressed', e.th === 'none');
  $('#thnow').hidden = !mth || mth === 'none' || !!(e.selected || e.order); $('#thnow').disabled = !!e.p.poster; if (mth) $('#thnow img').src = menuSrc(mth);  // posters are not cropped
  if (e.order) {  // tiles keyed "<group>.<page>", group headings "g<group>"
    const proj = id => WORK.find(s => s.id === e.sid).projects.find(p => p.id === id); let n = 0;
    tiles.innerHTML = e.groups.map((g, gi) => (g.name ? `<li class="ghead" data-i="g${gi}"><b>${esc(g.name)}</b><button data-a="up" aria-label="Move ${esc(g.name)} up">↑</button><button data-a="down" aria-label="Move ${esc(g.name)} down">↓</button></li>` : '')
      + g.ids.map((id, i) => { const p = proj(id), sp = series(p); return `<li draggable="true" data-i="${gi}.${i}"><img draggable="false" src="${esc(menuSrc(p.th || (p.imgs || p.cats[0].imgs)[0]))}" alt="" loading="lazy"${p.th === 'none' ? ' hidden' : ''}>
      <div class="meta"><b>${String(++n).padStart(2, '0')}</b><span>${esc(p.name)}</span></div>
      <div class="tools"><button data-a="left" aria-label="Move ${esc(p.name)} earlier">←</button><button data-a="right" aria-label="Move ${esc(p.name)} later">→</button></div></li>`
      + (sp.length ? `<li class="series"><ul>` : '') + sp.map((c, ci) => `<li class="tab" data-i="t${gi}-${i}.${ci}"><img draggable="false" src="${esc(menuSrc(c.th))}" alt="${c.n === undefined ? '' : 'Open ' + esc(c.name)}" loading="lazy">
      <div class="meta"${c.n === undefined ? '' : ` title="${esc(c.name)} · ${c.n} photos"`}><span>↳ ${esc(c.name)}${c.n === undefined ? '' : ' · ' + c.n}</span></div>
      <div class="tools"><button data-a="left" aria-label="Move ${esc(c.name)} earlier">←</button><button data-a="right" aria-label="Move ${esc(c.name)} later">→</button></div></li>`).join('') + (sp.length ? '</ul></li>' : ''); }).join('')).join('');
  } else if (e.main) {  // one tile per tab, keyed by its place; the picture opens the tab
    options();  // the list shows the tabs in their new order
    tiles.innerHTML = e.p.cats.map((c, i) => `<li draggable="true" data-i="${i}"><img draggable="false" src="${esc(menuSrc(tabTh(c)))}" alt="Open ${esc(c.name)}" loading="lazy">
      <div class="meta"><b>${String(i + 1).padStart(2, '0')}</b><span>↳ ${esc(c.name)} · ${c.imgs.length} photo${c.imgs.length === 1 ? '' : 's'}</span></div>
      <div class="tools"><button data-a="left" aria-label="Move ${esc(c.name)} earlier">←</button><button data-a="right" aria-label="Move ${esc(c.name)} later">→</button><button data-a="th" aria-pressed="${e.th === tabTh(c)}" title="Use this tab's photo as the page's menu photo">menu</button></div></li>`).join('');
  } else tiles.innerHTML = e.imgs.map((id, i) => {
    const cls = [added[id] ? 'new' : '', e.selected && i < 6 ? 'home-pick' : ''].filter(Boolean).join(' '), cap = captionOf(id);
    return `<li draggable="true" data-i="${i}" data-id="${esc(id)}"${cls ? ` class="${cls}"` : ''}><img draggable="false" src="${esc(src(id))}" alt="" loading="lazy">
    <div class="meta"><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(added[id] ? cap || 'new · no camera line' : e.selected ? rec(id)?.alt || owner(id) : cap || (photo ? 'no camera line' : ''))}</span>${e.selected && i < 6 ? '<span class="hbadge">home</span>' : ''}</div>
    <div class="tools"><button data-a="left" aria-label="Move ${i + 1} earlier">←</button><button data-a="right" aria-label="Move ${i + 1} later">→</button><button data-a="first" aria-label="Send ${i + 1} first"${i === 0 ? ' disabled' : ''}>#1</button>
    ${e.selected ? '' : `<button data-a="th" aria-pressed="${th === id}">menu</button>`}${e.cat ? `<button data-a="pth" aria-pressed="${mainOf(e).th === id}" title="Use as ${esc(e.p.name)}'s menu photo">page</button>` : ''}${e.selected ? '' : `<button data-a="star" aria-pressed="${isFeatured(id, e.sid)}" aria-label="In Selected work">${isFeatured(id, e.sid) ? '★' : '☆'}</button>`}
    ${e.selected ? '' : `<button data-a="hide" aria-label="Hide ${i + 1}" title="Take it off the site, keep it here">hide</button>`}<button class="x" data-a="x" aria-label="Remove ${i + 1}">×</button></div></li>`;
  }).join('') + (e.hid || []).map((id, j) => `<li class="hid" data-h="${j}" data-id="${esc(id)}"><img src="${esc(src(id))}" alt="" loading="lazy">
    <div class="meta"><b>hidden</b><span>${esc(captionOf(id))}</span></div>
    <div class="tools"><button data-a="show" aria-label="Show hidden photo ${j + 1} again">show</button><button class="x" data-a="x" aria-label="Remove hidden photo ${j + 1}">×</button></div></li>`).join('');
  if (focus) tiles.querySelector(`li[data-i="${focus[0]}"] [data-a="${focus[1]}"]`)?.focus();
}

const mainOf = e => page(`${e.sid}|${e.p.id}|`);  // a series' page, opened as itself
const change = focus => { page().touched = true; dirty = true; $('#status').textContent = 'unsaved changes'; syncBar(); draw(focus); };
const move = (from, to, a, l = page().imgs, g) => { if (to < 0 || to >= l.length || from === to) return; snapshot(); l.splice(to, 0, l.splice(from, 1)[0]); change(a && [g === undefined ? to : `${g}.${to}`, a]); };

function openPreview(i){
  const e = page(); if (e.order || !e.imgs?.length) return;
  pvAt = (i + e.imgs.length) % e.imgs.length;
  const id = e.imgs[pvAt], th = e.th || e.imgs[0], cap = captionOf(id);
  $('#pv-img').src = fullSrc(id);
  $('#pv-cap').textContent = `${pvAt + 1} / ${e.imgs.length} · ${cap || rec(id)?.alt || owner(id) || id}`;
  $('#pv-th').hidden = $('#pv-star').hidden = $('#pv-hide').hidden = !!e.selected;
  $('#pv-capbtn').hidden = !!(e.selected || e.p.poster);
  $('#pv-first').disabled = pvAt === 0;
  $('#pv-th').setAttribute('aria-pressed', th === id);
  const st = isFeatured(id, e.sid);
  $('#pv-star').setAttribute('aria-pressed', st); $('#pv-star').textContent = st ? '★' : '☆';
  if (!$('#preview').open) $('#preview').showModal();
}

tiles.addEventListener('click', ev => {
  if (page().main) { const e = page(), li = ev.target.closest('li'), b = ev.target.closest('button'); if (!li) return;
    const i = +li.dataset.i, c = e.p.cats[i];
    if (!b && ev.target.tagName === 'IMG') { $('#page').value = `${e.sid}|${e.p.id}|${c.name}`; return draw(); }  // open the tab
    if (b?.dataset.a === 'left' || b?.dataset.a === 'right') return move(i, i + (b.dataset.a === 'left' ? -1 : 1), b.dataset.a, e.p.cats);
    if (b?.dataset.a === 'th') { snapshot(); e.th = c.th || c.imgs[0]; change([i, 'th']); }
    return; }
  const hl = ev.target.closest('li[data-h]');
  if (hl) { const b = ev.target.closest('button'), e = page(), j = +hl.dataset.h, id = e.hid[j]; if (!b) return;  // a hidden photo: show it again (at the end) or remove it
    snapshot(); e.hid.splice(j, 1); if (b.dataset.a === 'show') e.imgs.push(id); return change(); }
  const tl = ev.target.closest('li.tab');
  if (tl) { const e = page(), [k, ci] = tl.dataset.i.slice(1).split('.'), [g, i] = k.split('-').map(Number), p = WORK.find(s => s.id === e.sid).projects.find(x => x.id === e.groups[g].ids[i]), b = ev.target.closest('button');  // a tab in Layout
    if (b) return move(+ci, +ci + (b.dataset.a === 'left' ? -1 : 1), b.dataset.a, p.cats || p.doors, 't' + k);
    if (ev.target.tagName === 'IMG' && p.cats) { options(`${e.sid}|${p.id}|${p.cats[ci].name}`); draw(); }  // a room is edited in the exhibition itself
    return; }
  if (!ev.target.closest('button') && ev.target.tagName === 'IMG' && !page().order) {
    const li = ev.target.closest('li'); if (li) openPreview(+li.dataset.i);
    return;
  }
  const b = ev.target.closest('button'); if (!b) return;
  if (page().order) { const e = page(), a = b.dataset.a, [g, i] = b.closest('li').dataset.i.replace('g', '').split('.').map(Number);
    if (a === 'left' || a === 'right') return move(i, i + (a === 'left' ? -1 : 1), a, e.groups[g].ids, g);
    const t = g + (a === 'up' ? -1 : 1); if (t < 0 || t >= e.groups.length) return;
    snapshot(); e.groups.splice(t, 0, e.groups.splice(g, 1)[0]); return change([`g${t}`, a]); }
  const i = +b.closest('li').dataset.i, e = page(), id = e.imgs[i];
  if (b.dataset.a === 'left' || b.dataset.a === 'right') return move(i, i + (b.dataset.a === 'left' ? -1 : 1), b.dataset.a);
  if (b.dataset.a === 'first') return move(i, 0, 'first');
  if (b.dataset.a === 'pth') { const m = mainOf(e); snapshot(); m.th = id; m.touched = true; change([i, 'pth']); return cropMenu(id); }  // the page's menu photo, from inside one of its series
  snapshot();
  if (b.dataset.a === 'th') e.th = id;
  if (b.dataset.a === 'star') { const c = chosen(e.sid); c.imgs = c.imgs.includes(id) ? c.imgs.filter(x => x !== id) : [...c.imgs, id]; c.touched = true; }
  if (b.dataset.a === 'x' || b.dataset.a === 'hide') { e.imgs.splice(i, 1); if (e.th === id) e.th = undefined; }  // no menu photo: the menu shows the first one
  if (b.dataset.a === 'hide') e.hid.push(id);
  change([Math.min(i, e.imgs.length - 1), b.dataset.a === 'x' ? 'x' : b.dataset.a]);
  if (b.dataset.a === 'th' && !e.p.poster) cropMenu(id);
});

let dragFrom = null;
tiles.addEventListener('dragstart', ev => { const li = ev.target.closest('li'); dragFrom = li.dataset.i; li.classList.add('drag'); ev.dataTransfer.effectAllowed = 'move'; });
tiles.addEventListener('dragover', ev => {
  const li = ev.target.closest('li[data-i]:not(.tab)'); if (!li || dragFrom === null) return;  // a series moves with its arrows only
  ev.preventDefault(); tiles.querySelectorAll('.over').forEach(x => x.classList.remove('over')); li.classList.add('over');
});
tiles.addEventListener('drop', ev => { ev.preventDefault(); const li = ev.target.closest('li[data-i]'); if (li && dragFrom !== null) {
  const e = page(), [g, i] = dragFrom.split('.').map(Number), [tg, ti] = li.dataset.i.split('.').map(Number);
  if (e.main) move(g, tg, undefined, e.p.cats); else if (!e.order) move(g, tg); else if (g === tg) move(i, ti, undefined, e.groups[g].ids, g);  // a page stays in its group
} dragFrom = null; });
tiles.addEventListener('dragend', () => { dragFrom = null; draw(); });

// fits the picture inside w x h (never cropped) as a JPEG blob that knows its size
const jpeg = async (bmp, w, h = w) => {
  const k = Math.min(1, w / bmp.width, h / bmp.height), c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return Object.assign(await c.convertToBlob({type: 'image/jpeg', quality: .82}), {w: c.width, h: c.height});
};

const takenIds = () => new Set([...WORK.flatMap(s => s.projects.flatMap(p => [p.th, ...(p.hid || []), ...(p.imgs || (p.cats || []).flatMap(c => [c.th, ...(c.hid || []), ...c.imgs]))])), ...Object.keys(labels), ...photos.map(r => r.id), ...Object.keys(added)]);
async function addFiles(fileList){
  const imgs = [...fileList].filter(f => /image\/jpe?g/i.test(f.type) || /\.jpe?g$/i.test(f.name));
  if (!imgs.length) return;
  const e = page(); if (e.selected || e.order || e.main) return;  // "all tabs" has no photos of its own: they go into a tab
  const taken = takenIds();
  snapshot();
  $('#status').textContent = 'reading photos…';
  for (const f of imgs) {
    const id = newId(e.p.id, f.name, taken), bmp = await createImageBitmap(f, {imageOrientation: 'from-image'}); taken.add(id);
    const big = await jpeg(bmp, 1600), cam = e.p.poster ? null : cameraLine(await f.arrayBuffer(), f.name);
    added[id] = {big, thumb: await jpeg(bmp, e.p.poster ? 1000 : 600), url: URL.createObjectURL(big), label: cam?.label, date: cam?.date};  // a poster's is for the home page and #design (1000 px: its text stays sharp), a photo's for the archive
    e.imgs.push(id);
  }
  change();
}
$('#files').addEventListener('change', async ev => { await addFiles(ev.target.files); ev.target.value = ''; });
// drag-and-drop JPEGs from Explorer / Finder straight onto the grid
addEventListener('dragover', ev => { if (dragFrom === null && ev.dataTransfer?.types?.includes('Files') && !page().selected && !page().order && !page().main) { ev.preventDefault(); tiles.classList.add('dropzone'); } });
addEventListener('dragleave', ev => { if (!ev.relatedTarget) tiles.classList.remove('dropzone'); });
addEventListener('drop', ev => {
  tiles.classList.remove('dropzone');
  if (dragFrom !== null || !ev.dataTransfer?.files?.length) return;
  ev.preventDefault(); addFiles(ev.dataTransfer.files);
});
// a menu photo from a file: only its small menu copy is saved, the page, the archive and Selected work never see it
// rename: the page's title and menu name; its address (#section/<id>) and photo files keep their id
$('#rename').addEventListener('click', () => {
  const k = $('#page').value, e = page(), name = prompt('Page name', e.p.name)?.trim();
  if (!name || name === e.p.name) return;
  snapshot(); e.p.name = name; options(k); change();
});
$('#editinfo').addEventListener('click', () => {
  const e = page(); if (e.selected || e.order) return;
  $('#ival').value = e.info ?? ''; $('#ibio').value = e.bio ?? '';
  const hasGrp = grouped(e.sid) && !e.cat;
  $('#igrpwrap').hidden = !hasGrp;
  if (hasGrp) {
    $('#groups').innerHTML = [...new Set(WORK.find(s => s.id === e.sid).projects.map(p => p.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('');
    $('#igrp').value = e.group || '';
  }
  $('#delpage').hidden = !!e.cat;
  $('#infodlg').showModal();
});
$('#infoform').addEventListener('submit', ev => {
  if (ev.submitter?.value !== 'ok') return;
  const e = page(), nextInfo = $('#ival').value.trim(), nextGrp = !$('#igrpwrap').hidden ? $('#igrp').value.trim() : e.group;
  const nextBio = $('#ibio').value.split('\n').map(l => l.trim()).filter(Boolean).join('\n');  // one paragraph per line, no empty ones
  if (nextInfo === e.info && nextBio === e.bio && nextGrp === e.group) return;
  const k = $('#page').value;
  snapshot(); e.info = nextInfo; e.bio = nextBio;
  if (nextGrp && nextGrp !== e.group) { e.group = nextGrp; e.p.group = nextGrp; edits.delete('order|' + e.sid); options(k); }
  change();
});
$('#delpage').addEventListener('click', () => {
  const e = page(); if (e.selected || e.order || e.cat) return;
  if (!confirm(`Delete page "${e.p.name}"? Its unused photos will be removed when you click Save.`)) return;
  $('#infodlg').close(); snapshot();
  const sec = WORK.find(s => s.id === e.sid), at = sec.projects.indexOf(e.p);
  sec.projects.splice(at, 1);
  deletedPages.push({sid: e.sid, id: e.p.id, orig: e.p.fresh ? [] : [...e.orig, ...(e.p.th ? [e.p.th] : [])], p: e.p, at});
  edits.delete($('#page').value); edits.delete('order|' + e.sid);
  dirty = true; options(`selected|${e.sid}`); $('#status').textContent = `deleted "${e.p.name}" (save to apply)`; syncBar(); draw();
});
$('#undo').addEventListener('click', doUndo);
$('#discard').addEventListener('click', async () => { if (!dirty || confirm('Discard all unsaved changes?')) { await load(); draw(); $('#status').textContent = 'discarded'; } });

function pvAct(fn){ const e = page(); if (!e.imgs?.length) return; fn(e, e.imgs[pvAt]); if (!e.imgs.length) $('#preview').close(); else openPreview(Math.min(pvAt, e.imgs.length - 1)); }
$('#pv-x').addEventListener('click', () => $('#preview').close());
$('#pv-p').addEventListener('click', () => openPreview(pvAt - 1));
$('#pv-n').addEventListener('click', () => openPreview(pvAt + 1));
$('#pv-first').addEventListener('click', () => pvAct((e) => { if (pvAt > 0) { move(pvAt, 0); pvAt = 0; } }));
$('#pv-th').addEventListener('click', () => pvAct((e, id) => { if (e.selected) return; snapshot(); e.th = id; change(); if (!e.p.poster) cropMenu(id); }));
$('#pv-star').addEventListener('click', () => pvAct((e, id) => { if (e.selected) return; snapshot(); const c = chosen(e.sid); c.imgs = c.imgs.includes(id) ? c.imgs.filter(x => x !== id) : [...c.imgs, id]; c.touched = true; change(); }));
$('#pv-hide').addEventListener('click', () => pvAct((e, id) => { if (e.selected) return; snapshot(); e.imgs.splice(pvAt, 1); e.hid.push(id); if (e.th === id) e.th = undefined; change(); }));
$('#pv-del').addEventListener('click', () => pvAct((e, id) => { snapshot(); e.imgs.splice(pvAt, 1); if (e.th === id) e.th = undefined; change(); }));
$('#pv-capbtn').addEventListener('click', () => pvAct((e, id) => {
  if (e.selected || e.p.poster) return;
  const next = prompt('Camera line / caption (leave blank to clear)', captionOf(id));
  if (next === null) return;
  snapshot(); labelEdits[id] = next.trim().replace(/"([^"]*)"/g, '“$1”').replace(/"/g, '”').replace(/\\/g, '/'); change();  // a " or \ would break labels.js, and with it every page
}));
$('#preview').addEventListener('click', ev => { if (ev.target === $('#preview')) $('#preview').close(); });
addEventListener('keydown', ev => {
  if ($('#cropdlg').open) return;  // its arrow keys move the frame
  if ($('#preview').open) {
    if (ev.key === 'ArrowLeft') openPreview(pvAt - 1);
    else if (ev.key === 'ArrowRight') openPreview(pvAt + 1);
    else if (ev.key.toLowerCase() === 's' && !$('#pv-star').hidden) $('#pv-star').click();
    else if (ev.key.toLowerCase() === 'm' && !$('#pv-th').hidden) $('#pv-th').click();
    else if (ev.key.toLowerCase() === 'h' && !$('#pv-hide').hidden) $('#pv-hide').click();
    else if (ev.key === '1' && !$('#pv-first').disabled) $('#pv-first').click();
    else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); $('#pv-del').click(); }
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    ev.preventDefault(); doUndo();
  }
});

// tile size toggle (S / M / L), remembered locally
const setSz = sz => { tiles.dataset.size = sz; document.querySelectorAll('.sizes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.sz === sz)); try { localStorage.setItem('skm-ed-size', sz); } catch (e) {} };
document.querySelector('.sizes').addEventListener('click', ev => { const b = ev.target.closest('button[data-sz]'); if (b) setSz(b.dataset.sz); });
try { const saved = localStorage.getItem('skm-ed-size'); if (saved) setSz(saved); } catch (e) {}

$('#thfile').addEventListener('change', async ev => {
  const e = page(), f = ev.target.files[0]; if (!f) return;
  snapshot();
  const id = newId(e.p.id, f.name, takenIds()), small = await jpeg(await createImageBitmap(f, {imageOrientation: 'from-image'}), 192, 120);
  added[id] = {menu: small, url: URL.createObjectURL(small), full: URL.createObjectURL(f)}; e.th = id;
  ev.target.value = ''; change(); if (!e.p.poster) cropMenu(id, added[id].full);
});

// menu photo crop: the menu box is 16:10 and most photos are vertical; the part picked here becomes the small menu copy at save
let menuVer = Date.now();  // a saved crop keeps its file name: a new ?v shows it
const menuSrc = id => crops[id]?.url || added[id]?.url || `../assets/home/t/${id}.jpg?v=${menuVer}`;
async function cropMenu(id, url = fullSrc(id)){
  const img = $('#crop-img'); img.src = url;
  try { await img.decode(); } catch (err) { $('#status').textContent = 'no full-size copy of this menu photo: pick it again with "menu photo from a file" to crop it'; return; }
  const W = img.naturalWidth, H = img.naturalHeight, fw = Math.min(W, H * 1.6);
  crop = {id, W, H, fw, fh: fw / 1.6}; $('#cropdlg').showModal();
  putCrop((W - fw) / 2, (H - crop.fh) / 2); $('#crop-frame').focus();
}
function putCrop(x, y){
  const c = crop, k = $('#crop-img').clientWidth / c.W;
  c.x = Math.max(0, Math.min(c.W - c.fw, x)); c.y = Math.max(0, Math.min(c.H - c.fh, y));
  Object.assign($('#crop-frame').style, {left: c.x * k + 'px', top: c.y * k + 'px', width: c.fw * k + 'px', height: c.fh * k + 'px'});
}
// a corner resizes the frame (always 16:10) from the opposite corner, as in Lightroom; never smaller than the menu copy itself
function sizeCrop(h, w, ax, ay){
  const c = crop, sx = h.includes('e') ? 1 : -1, sy = h.includes('s') ? 1 : -1;
  w = Math.max(Math.min(192, c.W, c.H * 1.6), Math.min(w, sx > 0 ? c.W - ax : ax, (sy > 0 ? c.H - ay : ay) * 1.6));
  c.fw = w; c.fh = w / 1.6; putCrop(sx > 0 ? ax : ax - w, sy > 0 ? ay : ay - c.fh);
}
$('#crop-frame').addEventListener('pointerdown', ev => {
  const f = ev.currentTarget, h = ev.target.dataset.h, r = $('#crop-img').getBoundingClientRect(), k = r.width / crop.W, {x, y, fw, fh} = crop, px = ev.clientX, py = ev.clientY;
  const ax = h?.includes('e') ? x : x + fw, ay = h?.includes('s') ? y : y + fh;  // the corner that stays put
  f.setPointerCapture(ev.pointerId);
  f.onpointermove = m => h ? sizeCrop(h, Math.max(Math.abs((m.clientX - r.left) / k - ax), Math.abs((m.clientY - r.top) / k - ay) * 1.6), ax, ay)
    : putCrop(x + (m.clientX - px) / k, y + (m.clientY - py) / k);
  f.onpointerup = () => { f.onpointermove = null; };
});
$('#crop-frame').addEventListener('dblclick', () => $('#crop-ok').click());
$('#crop-frame').addEventListener('keydown', ev => {
  if (ev.key === 'Enter') { ev.preventDefault(); return $('#crop-ok').click(); }
  const z = {'+': 1.05, '=': 1.05, '-': 1 / 1.05}[ev.key], c = crop;
  if (z) { const cx = c.x + c.fw / 2, cy = c.y + c.fh / 2, w = Math.max(Math.min(192, c.W), Math.min(c.fw * z, c.W, c.H * 1.6));  // bigger or smaller around its centre
    c.fw = w; c.fh = w / 1.6; return putCrop(cx - w / 2, cy - c.fh / 2); }
  const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[ev.key]; if (!d) return;
  ev.preventDefault(); const s = c.fh * (ev.shiftKey ? .25 : .05); putCrop(c.x + d[0] * s, c.y + d[1] * s);
});
for (const [b, whole] of [['#crop-ok', false], ['#crop-whole', true]]) $(b).addEventListener('click', async () => {
  const c = crop, img = $('#crop-img'), cv = new OffscreenCanvas(192, 120), g = cv.getContext('2d');
  if (!whole) { g.imageSmoothingQuality = 'high'; g.drawImage(img, c.x, c.y, c.fw, c.fh, 0, 0, 192, 120); }
  const blob = whole ? await jpeg(await createImageBitmap(img), 192, 120) : await cv.convertToBlob({type: 'image/jpeg', quality: .82});
  crops[c.id] = {blob, url: URL.createObjectURL(blob)};
  page().touched = dirty = true; $('#status').textContent = 'unsaved changes';
  $('#cropdlg').close(); draw();
});
$('#crop-x').addEventListener('click', () => $('#cropdlg').close());
new ResizeObserver(() => crop && $('#cropdlg').open && putCrop(crop.x, crop.y)).observe($('#crop-img'));  // the frame follows the photo when the window changes size
$('#thnone').addEventListener('click', () => { const e = page(); snapshot(); e.th = e.th !== 'none' ? 'none' : e.origTh !== 'none' ? e.origTh : undefined; change(); });  // th 'none': the menu row shows only the name, its series keep their photos
$('#thnow').addEventListener('click', () => { const e = page(); if (!e.p?.poster) cropMenu(e.main ? e.th || e.p.cats[0].imgs[0] : e.th || e.imgs[0], added[e.th]?.full); });

const fail = msg => { $('#errors').textContent = msg; $('#status').textContent = ''; };

// where saves go: scripts/serve.py writes them (any browser), else a folder picked in Chrome/Edge
async function store(){
  if ((await fetch('/__can-save', {cache: 'no-store'}).catch(() => ({}))).status === 204) {
    const send = (p, method, body) => fetch('/' + p, {method, body, headers: {'X-Skimart-Save': '1'}}).then(r => { if (!r.ok) throw new Error(`${p}: ${r.status} ${r.statusText}`); });
    return {file: p => fetch('/' + p, {cache: 'no-store', headers: {'X-Skimart-Raw': '1'}}).then(r => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.blob(); }),
      write: (p, data) => send(p, 'PUT', data), remove: p => send(p, 'DELETE').catch(() => {})};
  }
  if (!window.showDirectoryPicker) throw new Error('start the site with python3 scripts/serve.py to save (or use Chrome/Edge)');
  try { dir ||= await showDirectoryPicker({id: 'skimart-site', mode: 'readwrite'}); await dir.getFileHandle('index.html'); await dir.getDirectoryHandle('data'); }
  catch (err) { dir = null; throw err.name === 'AbortError' ? err : new Error('pick the site folder: the one that holds index.html'); }
  const at = async (p, create = false) => { const parts = p.split('/'), name = parts.pop(); let d = dir; for (const s of parts) d = await d.getDirectoryHandle(s, {create}); return [d, name]; };
  return {file: async p => { const [d, n] = await at(p); return (await d.getFileHandle(n)).getFile(); },
    write: async (p, data) => { const [d, n] = await at(p, true), w = await (await d.getFileHandle(n, {create: true})).createWritable(); await w.write(data); await w.close(); },
    remove: async p => { const [d, n] = await at(p).catch(() => []); await d?.removeEntry(n).catch(() => {}); }};
}

$('#save').addEventListener('click', async () => {
  $('#errors').textContent = '';
  let st;
  try { st = await store(); } catch (err) { if (err.name !== 'AbortError') fail('Not saved: ' + err.message); return; }
  $('#status').textContent = 'saving…';
  const {file, write} = st, has = p => file(p).then(() => true, () => false);
  try {
    // read the files as they are now on disk, so nothing saved since this page loaded is lost
    let html = await (await file('index.html')).text(), ph = JSON.parse(await (await file('data/photos.json')).text());
    const labJs = await (await file('assets/home/labels.js')).text(), lab = readLabels(labJs), pages = [...edits.values()].filter(e => e.touched && !e.selected && !e.order && !deletedPages.some(d => d.p === e.p)), photoPages = pages.filter(e => !e.main);  // a page with tabs keeps its photos in them
    for (const e of pages) {  // before any file is written: an empty new page or an emptied tab would break the menu
      const fresh = e.p.fresh || e.p.cats?.find(c => c.name === e.cat)?.fresh;
      if ((fresh || e.cat) && !e.imgs.length) throw new Error(`"${e.cat || e.p.name}" has no photos yet: add some first`);
      if (fresh) html = e.p.fresh ? insertProject(html, e.sid, e.p) : insertCat(html, e.p.id, {name: e.cat, info: e.info});
    }
    for (const e of photoPages) for (const id of e.imgs) if (added[id]) {
      await write(`assets/home/${id}.jpg`, added[id].big);
      if (added[id].thumb) await write(`assets/archive/t/${id}.jpg`, added[id].thumb);
      if (added[id].label) lab[id] = added[id].label;
    }
    for (const d of deletedPages) html = deleteProject(html, d.sid, d.id);
    for (const s of WORK) for (const p of s.projects) html = p.cats ? orderCats(html, p.id, p.cats.map(c => c.name)) : p.doors ? orderDoors(html, p.id, p.doors) : html;  // unchanged order: unchanged text
    for (const e of pages) html = editIndex(html, {proj: e.p.id, cat: e.cat, imgs: e.imgs, hid: e.hid, th: e.th === e.origTh ? undefined : e.th ?? null, name: e.p.name, info: e.info !== e.origInfo ? e.info : undefined, bio: e.bio !== e.origBio ? e.bio : undefined, group: e.group !== e.origGroup ? e.group : undefined});
    for (const [id, val] of Object.entries(labelEdits)) { if (val) lab[id] = val; else delete lab[id]; }
    // photos taken off a page (or a deleted page) and used nowhere else lose their caption, archive record and files
    const used = html.replace(/^const SELECTED = .*$/m, '');  // a starred photo is not "used": Selected work drops it below
    const gone = [...photoPages.flatMap(e => e.orig.filter(id => !e.imgs.includes(id))), ...deletedPages.flatMap(d => d.orig)].filter(id => !used.includes(`"${id}"`) && !used.includes(`'${id}'`));
    gone.forEach(id => delete lab[id]);
    if (deletedPages.length) ph = editPhotos(ph, {name: '', ids: [], removed: gone});
    for (const e of photoPages) if (!e.p.poster) for (const [name, ids] of e.p.cats ? e.p.cats.map(c => [c.name, edits.get(`${e.sid}|${e.p.id}|${c.name}`)?.imgs || c.imgs]) : [[e.p.name, e.imgs]]) ph = editPhotos(ph, {name, removed: gone, ids,  // a series' photos are named after it ("Qamoum, photo 3"), so no two share a name
      added: Object.fromEntries(e.imgs.filter(id => added[id]?.thumb).map(id => [id, {w: added[id].thumb.w, h: added[id].thumb.h, date: added[id].date}]))});
    for (const e of pages) {  // the menu shows th, or the first photo: its small copy must exist
      const th = e.th || e.imgs?.[0];  // a tab's row shows its own menu photo, else its first
      if (th && th !== 'none' && !crops[th] && !(await has(`assets/home/t/${th}.jpg`))) await write(`assets/home/t/${th}.jpg`, added[th]?.menu || await jpeg(await createImageBitmap(added[th]?.big || await file(`assets/home/${th}.jpg`)), 192, 120));
    }
    // Selected work lives in index.html, one list per section; removed photos leave every list
    const cur = readSelected(html), lists = [...edits.values()].filter(e => e.selected && e.touched);
    lists.forEach(c => { cur[c.sid] = c.imgs; });
    for (const k in cur) cur[k] = cur[k].filter(id => !gone.includes(id) && !photoPages.some(e => e.hid.includes(id)));  // hidden photos leave Selected work too
    html = editSelected(html, cur);
    for (const o of edits.values()) if (o.order && o.touched) html = orderProjects(html, o.sid, o.groups.flatMap(g => g.ids));
    const photo = lists.find(c => c.sid === 'photography');
    // hidden: off the site everywhere, the archive too (a flag, so its tags stay); shown again: back
    const hidNow = new Set(photoPages.flatMap(e => e.hid)), shownNow = new Set(photoPages.flatMap(e => e.imgs));
    ph.forEach(r => { if (hidNow.has(r.id)) r.hidden = true; else if (shownNow.has(r.id)) delete r.hidden; });  // photography's list is what the archive calls featured
    if (photo) { const on = new Set(cur.photography); ph.forEach(r => { r.featured = on.has(r.id); }); }
    if (siteDirty) html = editSite(html, site);
    const labText = writeLabels(labJs, lab);
    await write('assets/home/labels.js', labText); await write('data/photos.json', photosJson(ph)); await write('index.html', bumpLabels(html, labText));
    for (const id of gone) for (const p of [`assets/home/${id}.jpg`, `assets/home/t/${id}.jpg`, `assets/archive/t/${id}.jpg`]) await st.remove(p);
    // a menu photo that changed leaves its small copy behind: drop it unless some page's menu still shows it (same rule as add_page.py)
    const inMenu = new Set(readWork(html).flatMap(s => s.projects.flatMap(p => [p.th || (p.imgs || p.cats?.[0]?.imgs || [])[0], ...(p.cats || []).map(c => c.th || c.imgs[0])])));  // as index.html's item()
    for (const [id, c] of Object.entries(crops)) if (inMenu.has(id)) await write(`assets/home/t/${id}.jpg`, c.blob);  // a crop of any photo the menu shows
    for (const id of new Set([...pages.map(e => e.origTh || e.orig[0]), ...deletedPages.map(d => d.p.th || d.orig[0])])) if (id && !gone.includes(id) && !inMenu.has(id)) await st.remove(`assets/home/t/${id}.jpg`);
    menuVer = Date.now(); await load(); draw(); $('#status').textContent = 'saved';
  } catch (err) { fail('Not saved: ' + err.message); }
});

addEventListener('beforeunload', ev => { if (dirty) ev.preventDefault(); });
$('#page').addEventListener('change', () => { siteMode = false; draw(); });
await load(); draw();
