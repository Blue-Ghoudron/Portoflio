import {
  readWork, editIndex, readLabels, writeLabels, bumpLabels,
  readSite, editSite, renameSection, renameGroup, renameCat
} from './pages-core.js';

const TOKEN = document.querySelector('meta[name="skm-edit-token"]')?.content || '';
const IN_FRAME = window.self !== window.top;
const MULTILINE_SITE = new Set(['homeName', 'aboutBig', 'homeBio', 'aboutBio', 'aboutSelectedText']);

let editOn = true;
let workCache = null;
let labelsCache = null;
let siteCache = null;

const siteEdits = new Map();       // siteKey -> string
const sectionRenames = new Map();  // sid -> newName
const groupRenames = new Map();    // `${sid}|${oldGroup}` -> { sid, oldGroup, newGroup }
const catRenames = new Map();      // `${proj}|${oldName}` -> { proj, oldName, newName }
const workEdits = new Map();       // `${proj}|${cat}` -> { proj, cat, name?, info?, bio?, imgs?, hid? }
const labelEdits = new Map();      // photoId -> newCaption
const htmlEdits = new Map();       // Element -> { path, old, new }
const undoStack = [];              // () => void

const bar = document.createElement('div');
bar.id = 'skm-edit-bar';
if (IN_FRAME) bar.className = 'in-frame';
bar.innerHTML = `
  <button type="button" id="skm-toggle" aria-pressed="true" title="Toggle edit mode (Alt+E)">Edit ON</button>
  <span id="skm-status">Click any text to edit</span>
  <button type="button" id="skm-undo" disabled>Undo</button>
  <button type="button" id="skm-save" disabled title="Save changes (Ctrl+S)">Save</button>
  ${IN_FRAME ? '' : '<a href="/tools/pages.html" target="_blank" rel="noopener">Full Editor ↗</a>'}
`;
document.body.appendChild(bar);
document.body.classList.add('skm-edit-on');

const toggleBtn = bar.querySelector('#skm-toggle');
const statusEl = bar.querySelector('#skm-status');
const undoBtn = bar.querySelector('#skm-undo');
const saveBtn = bar.querySelector('#skm-save');

function pendingCount() {
  return siteEdits.size + sectionRenames.size + groupRenames.size + catRenames.size + workEdits.size + labelEdits.size + htmlEdits.size;
}

function setStatus(msg, isErr = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle('err', isErr);
}

function refreshBar() {
  const n = pendingCount();
  saveBtn.disabled = n === 0;
  undoBtn.disabled = undoStack.length === 0;
  if (n > 0) setStatus(`${n} unsaved change${n === 1 ? '' : 's'}`);
  else if (!statusEl.classList.contains('err') && statusEl.textContent !== 'Saved ✓') {
    setStatus(editOn ? 'Click any text to edit' : 'Edit mode paused');
  }
}

function setEditMode(on) {
  editOn = on;
  document.body.classList.toggle('skm-edit-on', on);
  toggleBtn.setAttribute('aria-pressed', String(on));
  toggleBtn.textContent = on ? 'Edit ON' : 'Edit OFF';
  document.querySelectorAll('[data-skm-editable]').forEach(el => {
    if (on) el.setAttribute('contenteditable', 'plaintext-only');
    else el.removeAttribute('contenteditable');
  });
  refreshBar();
}

toggleBtn.addEventListener('click', () => setEditMode(!editOn));

function getRoute() {
  // clean addresses: photography/gnawa/#qamoum -> photography, gnawa, qamoum (relative to the <base>, the site root)
  const rel = location.pathname.slice(new URL('./', document.baseURI).pathname.length).replace(/(^|\/)index\.html$/, '');
  const parts = [...rel.split('/'), decodeURIComponent(location.hash.slice(1))].filter(Boolean);
  return { sid: parts[0] || '', pid: parts[1] || '', room: parts[2] || '' };
}

function upsertWorkEdit(proj, cat, patch) {
  const key = `${proj}|${cat || ''}`;
  const prev = workEdits.get(key) || { proj, cat: cat || '' };
  workEdits.set(key, { ...prev, ...patch });
  refreshBar();
}

function photoIdFromFigure(fig) {
  const img = fig.querySelector('img');
  const src = img?.getAttribute('src') || '';
  const m = src.match(/assets\/home\/([^/?#]+)\.jpg/);
  return m ? m[1] : null;
}

function renumberGrid(grid) {
  grid.querySelectorAll('figure figcaption .no').forEach((el, i) => {
    el.textContent = String(i + 1).padStart(2, '0');
  });
}

function readEditableText(el, multiline) {
  if (!multiline) return (el.textContent || '').replace(/\r?\n+/g, ' ').trim();
  const raw = el.innerText.replace(/\r\n/g, '\n');
  return raw.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

function makeEditable(el, kind, initialText, onChange, multiline = false) {
  if (el.dataset.skmEditable) return;
  el.dataset.skmEditable = kind;
  el.dataset.skmOrig = initialText;
  if (editOn) el.setAttribute('contenteditable', 'plaintext-only');

  el.addEventListener('click', e => {
    if (!editOn) return;
    e.preventDefault();
    e.stopPropagation();
  });

  el.addEventListener('keydown', e => {
    if (!editOn) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (pendingCount() > 0) saveAll();
      return;
    }
    if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      el.blur();
    }
  });

  let beforeSnapshot = initialText;
  el.addEventListener('focus', () => {
    beforeSnapshot = el.innerText;
  });

  el.addEventListener('input', () => {
    onChange(readEditableText(el, multiline));
  });

  el.addEventListener('blur', () => {
    const after = el.innerText;
    if (after !== beforeSnapshot) {
      const snap = beforeSnapshot;
      undoStack.push(() => {
        el.innerText = snap;
        onChange(readEditableText(el, multiline));
      });
      refreshBar();
    }
  });
}

function wrapFirstText(parent) {
  const existing = parent.querySelector(':scope > .skm-lbl');
  if (existing) return existing;
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
      const span = document.createElement('span');
      span.className = 'skm-lbl';
      span.textContent = node.textContent;
      parent.replaceChild(span, node);
      return span;
    }
  }
  return null;
}

function wireSiteElements() {
  document.querySelectorAll('[data-site]').forEach(el => {
    const key = el.dataset.site;
    if (!key) return;
    const multiline = MULTILINE_SITE.has(key);
    const orig = (siteCache && key in siteCache) ? siteCache[key] : readEditableText(el, multiline);
    makeEditable(el, 'site', orig, val => {
      if (val === orig) siteEdits.delete(key);
      else siteEdits.set(key, val);
      refreshBar();
    }, multiline);
  });
}

function wireSidebarWork() {
  const workNav = document.getElementById('work');
  if (!workNav || workNav.dataset.skmWired) return;
  workNav.dataset.skmWired = '1';

  workNav.querySelectorAll('.sec[data-sec]').forEach(secEl => {
    const sid = secEl.dataset.sec;
    const secData = workCache?.find(s => s.id === sid);
    const sSpan = secEl.querySelector(':scope > button.sbtn > span');
    const sLbl = sSpan && wrapFirstText(sSpan);
    if (sLbl) {
      const orig = secData?.name || sLbl.textContent.trim();
      makeEditable(sLbl, 'sec-name', orig, val => {
        if (!val || val === orig) sectionRenames.delete(sid);
        else sectionRenames.set(sid, val);
        refreshBar();
      });
    }

    secEl.querySelectorAll('.gsec').forEach(gEl => {
      const gSpan = gEl.querySelector(':scope > button.gbtn > span');
      const gLbl = gSpan && wrapFirstText(gSpan);
      if (!gLbl) return;
      const firstHref = gEl.querySelector('a[href]')?.getAttribute('href') || '';
      const pid = firstHref.split(/[/#]/)[1] || '';
      const origGroup = secData?.projects.find(p => p.id === pid)?.group || gLbl.textContent.trim();
      makeEditable(gLbl, 'group-name', gLbl.textContent.trim(), val => {
        const key = `${sid}|${origGroup}`;
        if (!val || val.toLowerCase() === origGroup.toLowerCase()) groupRenames.delete(key);
        else groupRenames.set(key, { sid, oldGroup: origGroup, newGroup: val });
        refreshBar();
      });
    });

    secEl.querySelectorAll('a[href] .nm').forEach(nmEl => {
      const a = nmEl.closest('a');
      const parts = (a?.getAttribute('href') || '').split(/[/#]/).filter(Boolean);  // clean address: section/project/[#tab]
      const pid = parts[1];
      if (!pid || parts[2] || pid === 'archive') return;
      const lbl = wrapFirstText(nmEl);
      if (!lbl) return;
      const origName = secData?.projects.find(p => p.id === pid)?.name || lbl.textContent.trim();
      makeEditable(lbl, 'proj-name', origName, val => {
        if (val) upsertWorkEdit(pid, '', { name: val });
        refreshBar();
      });
    });
  });
}

function escHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wireHtmlText(el, path) {
  if (el.children.length > 0) return;
  const orig = el.textContent;
  if (!orig || !orig.trim()) return;
  makeEditable(el, 'html', orig, val => {
    const base = el.dataset.skmOrig ?? orig;
    if (val === base) htmlEdits.delete(el);
    else htmlEdits.set(el, { path, old: escHtml(base), new: escHtml(val), rawNew: val });
    refreshBar();
  });
}

function insertInfoEditor(anchorEl, rawInfo, onUpdate) {
  if (anchorEl.nextElementSibling?.classList.contains('skm-info-row')) return;
  const row = document.createElement('div');
  row.className = 'skm-info-row';
  row.innerHTML = `<span class="skm-info-tag">info</span><span class="skm-info-val"></span>`;
  const valEl = row.querySelector('.skm-info-val');
  valEl.textContent = rawInfo || '';
  anchorEl.insertAdjacentElement('afterend', row);
  makeEditable(valEl, 'info', rawInfo || '', onUpdate);
}

function findCategoryNameForBio(bioEl) {
  let prev = bioEl.previousElementSibling;
  while (prev) {
    if (prev.classList.contains('cat-head')) {
      return prev.querySelector('h3.cat')?.dataset.skmOrig || prev.querySelector('h3.cat')?.textContent.trim() || '';
    }
    if (prev.classList.contains('grid') || prev.classList.contains('tools')) break;
    prev = prev.previousElementSibling;
  }
  return '';
}

function wireFigure(fig, pid, catName) {
  if (fig.dataset.skmFigWired) return;
  fig.dataset.skmFigWired = '1';
  const id = photoIdFromFigure(fig);
  if (!id) return;

  const cam = fig.querySelector('figcaption .cam');
  if (cam) {
    const origLabel = labelsCache && (id in labelsCache)
      ? labelsCache[id]
      : cam.innerText.replace(/\n+/g, ' · ').trim();
    makeEditable(cam, 'caption', origLabel, val => {
      const clean = val.replace(/\r?\n+/g, ' · ').trim();
      if (clean === origLabel) labelEdits.delete(id);
      else labelEdits.set(id, clean);
      refreshBar();
    });
  }

  const grid = fig.closest('.grid');
  const pill = document.createElement('div');
  pill.className = 'skm-fig-bar';
  pill.innerHTML = `
    <button type="button" data-act="left" title="Move left">←</button>
    <button type="button" data-act="right" title="Move right">→</button>
    <button type="button" data-act="hide" title="Hide from site (keeps file)">hide</button>
  `;
  pill.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const act = e.target.closest('button')?.dataset.act;
    if (!act || !grid) return;

    const currentIds = () => [...grid.querySelectorAll('figure')].map(photoIdFromFigure).filter(Boolean);

    if (act === 'left' && fig.previousElementSibling) {
      grid.insertBefore(fig, fig.previousElementSibling);
      renumberGrid(grid);
      upsertWorkEdit(pid, catName, { imgs: currentIds() });
      undoStack.push(() => {
        if (fig.nextElementSibling) grid.insertBefore(fig.nextElementSibling, fig);
        renumberGrid(grid);
        upsertWorkEdit(pid, catName, { imgs: currentIds() });
      });
      refreshBar();
    } else if (act === 'right' && fig.nextElementSibling) {
      grid.insertBefore(fig.nextElementSibling, fig);
      renumberGrid(grid);
      upsertWorkEdit(pid, catName, { imgs: currentIds() });
      undoStack.push(() => {
        if (fig.previousElementSibling) grid.insertBefore(fig, fig.previousElementSibling);
        renumberGrid(grid);
        upsertWorkEdit(pid, catName, { imgs: currentIds() });
      });
      refreshBar();
    } else if (act === 'hide') {
      const nextSibling = fig.nextElementSibling;
      fig.remove();
      renumberGrid(grid);
      const key = `${pid}|${catName || ''}`;
      const existing = workEdits.get(key) || {};
      const baseProj = workCache?.find(p => p.id === pid);
      const baseTarget = catName ? baseProj?.cats?.find(c => c.name === catName) : baseProj;
      const prevHid = existing.hid ? [...existing.hid] : [...(baseTarget?.hid || [])];
      const nextHid = prevHid.includes(id) ? prevHid : [...prevHid, id];
      upsertWorkEdit(pid, catName, { imgs: currentIds(), hid: nextHid });
      undoStack.push(() => {
        if (nextSibling && nextSibling.parentNode === grid) grid.insertBefore(fig, nextSibling);
        else grid.appendChild(fig);
        renumberGrid(grid);
        upsertWorkEdit(pid, catName, { imgs: currentIds(), hid: prevHid });
      });
      refreshBar();
    }
  });
  fig.appendChild(pill);
}

function scan() {
  if (location.pathname.startsWith('/assets/boulevard/')) {
    const rel = location.pathname.slice(1) + (location.pathname.endsWith('/') ? 'index.html' : '');
    document.querySelectorAll('h1, h2, h3, p, figcaption').forEach(el => {
      if (!el.closest('#skm-edit-bar')) wireHtmlText(el, rel);
    });
    return;
  }

  wireSiteElements();
  wireSidebarWork();

  const view = document.getElementById('view');
  if (!view) return;
  const { sid, pid } = getRoute();

  // Section overview page (#photography, #design, #workshops)
  if (sid && !pid && sid !== 'about') {
    const secH2 = view.querySelector('section.proj > h2');
    const secData = workCache?.find(s => s.id === sid);
    if (secH2 && secData) {
      makeEditable(secH2, 'sec-name', secData.name, val => {
        if (!val || val === secData.name) sectionRenames.delete(sid);
        else sectionRenames.set(sid, val);
        refreshBar();
      });
    }
    return;
  }

  // Project page
  const proj = view.querySelector('section.proj');
  if (!proj || proj.classList.contains('about') || proj.classList.contains('archive') || !pid) return;
  const projData = workCache?.flatMap(s => s.projects).find(p => p.id === pid);

  const h2 = proj.querySelector(':scope > h2');
  if (h2) {
    const origName = projData?.name || h2.textContent;
    makeEditable(h2, 'proj-name', origName, val => {
      if (val) upsertWorkEdit(pid, '', { name: val });
      refreshBar();
    });
    if (projData) {
      insertInfoEditor(h2, projData.info || '', val => {
        upsertWorkEdit(pid, '', { info: val });
      });
    }
  }

  const tools = proj.querySelector(':scope > .tools');
  let projBio = proj.querySelector(':scope > .bio');
  const wireProjBio = bioEl => {
    const origBio = [...bioEl.querySelectorAll('p')].map(p => p.textContent).join('\n');
    makeEditable(bioEl, 'proj-bio', origBio, val => {
      upsertWorkEdit(pid, '', { bio: val.replace(/\n{2,}/g, '\n') });
    }, true);
  };
  if (projBio) {
    wireProjBio(projBio);
  } else if (tools && !proj.querySelector(':scope > .skm-add-bio')) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'skm-add-bio';
    addBtn.textContent = '+ add bio';
    addBtn.addEventListener('click', () => {
      const bioEl = document.createElement('div');
      bioEl.className = 'bio';
      bioEl.innerHTML = '<p></p>';
      tools.parentNode.insertBefore(bioEl, tools);
      addBtn.remove();
      wireProjBio(bioEl);
      bioEl.focus();
    });
    tools.parentNode.insertBefore(addBtn, tools);
  }

  proj.querySelectorAll(':scope > .cat-head').forEach(head => {
    const catH3 = head.querySelector('h3.cat');
    if (!catH3) return;
    const origCat = catH3.textContent.trim();
    const catData = projData?.cats?.find(c => c.name === origCat);
    makeEditable(catH3, 'cat-name', origCat, val => {
      const key = `${pid}|${origCat}`;
      if (!val || val === origCat) catRenames.delete(key);
      else catRenames.set(key, { proj: pid, oldName: origCat, newName: val });
      refreshBar();
    });
    if (catData) {
      insertInfoEditor(head, catData.info || '', val => {
        upsertWorkEdit(pid, origCat, { info: val });
      });
    }
  });

  proj.querySelectorAll(':scope > .bio').forEach(b => {
    if (b !== projBio) {
      const cat = findCategoryNameForBio(b);
      if (cat) {
        const origBio = [...b.querySelectorAll('p')].map(p => p.textContent).join('\n');
        makeEditable(b, 'cat-bio', origBio, val => {
          upsertWorkEdit(pid, cat, { bio: val.replace(/\n{2,}/g, '\n') });
        }, true);
      }
    }
  });

  proj.querySelectorAll('.grid').forEach(grid => {
    let catName = '';
    let prev = grid.previousElementSibling;
    while (prev) {
      if (prev.classList.contains('cat-head')) {
        const h3 = prev.querySelector('h3.cat');
        catName = h3?.dataset.skmOrig || h3?.textContent.trim() || '';
        break;
      }
      if (prev.classList.contains('grid') || prev.classList.contains('tools')) break;
      prev = prev.previousElementSibling;
    }
    grid.querySelectorAll('figure').forEach(fig => wireFigure(fig, pid, catName));
  });
}

async function preloadData() {
  try {
    const [idxRes, lblRes] = await Promise.all([
      fetch('/index.html', { cache: 'no-store', headers: { 'X-Skimart-Raw': '1' } }),
      fetch('/assets/home/labels.js', { cache: 'no-store' })
    ]);
    if (idxRes.ok) {
      const html = await idxRes.text();
      workCache = readWork(html);
      siteCache = readSite(html);
    }
    if (lblRes.ok) labelsCache = readLabels(await lblRes.text());
  } catch (err) {
    // Non-fatal on standalone pages
  }
}

async function saveAll() {
  if (pendingCount() === 0) return;
  saveBtn.disabled = true;
  setStatus('Saving…');
  try {
    const needsIndex = siteEdits.size > 0 || sectionRenames.size > 0 || groupRenames.size > 0 || catRenames.size > 0 || workEdits.size > 0 || labelEdits.size > 0;
    if (needsIndex) {
      const idxRes = await fetch('/index.html', { cache: 'no-store', headers: { 'X-Skimart-Raw': '1' } });
      if (!idxRes.ok) throw new Error('Could not read index.html');
      let html = await idxRes.text();

      if (siteEdits.size > 0) {
        const nextSite = { ...readSite(html) };
        for (const [k, v] of siteEdits.entries()) nextSite[k] = v;
        html = editSite(html, nextSite);
      }

      if (labelEdits.size > 0) {
        const lblRes = await fetch('/assets/home/labels.js', { cache: 'no-store' });
        if (!lblRes.ok) throw new Error('Could not read labels.js');
        const lblJs = await lblRes.text();
        const labels = readLabels(lblJs);
        for (const [id, text] of labelEdits.entries()) {
          if (text) labels[id] = text;
          else delete labels[id];
        }
        const nextLblJs = writeLabels(lblJs, labels);
        const putLbl = await fetch('/assets/home/labels.js', {
          method: 'PUT',
          headers: { 'X-Skimart-Save': '1', 'Content-Type': 'text/javascript; charset=utf-8' },
          body: nextLblJs
        });
        if (!putLbl.ok) throw new Error(`Failed saving labels.js (${putLbl.status})`);
        html = bumpLabels(html, nextLblJs);
        labelsCache = labels;
      }

      for (const [sid, name] of sectionRenames.entries()) {
        html = renameSection(html, sid, name);
      }
      for (const { sid, oldGroup, newGroup } of groupRenames.values()) {
        html = renameGroup(html, sid, oldGroup, newGroup);
      }
      for (const { proj, oldName, newName } of catRenames.values()) {
        html = renameCat(html, proj, oldName, newName);
      }
      for (const edit of workEdits.values()) {
        const renamed = edit.cat ? catRenames.get(`${edit.proj}|${edit.cat}`)?.newName : undefined;
        html = editIndex(html, { ...edit, cat: renamed || edit.cat });
      }

      const putIdx = await fetch('/index.html', {
        method: 'PUT',
        headers: { 'X-Skimart-Save': '1', 'Content-Type': 'text/html; charset=utf-8' },
        body: html
      });
      if (!putIdx.ok) throw new Error(`Failed saving index.html (${putIdx.status})`);
      workCache = readWork(html);
      siteCache = readSite(html);
    }

    for (const [el, edit] of htmlEdits.entries()) {
      const res = await fetch('/__edit-html', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Skimart-Save': '1',
          'X-Skimart-Token': TOKEN
        },
        body: JSON.stringify({ path: edit.path, old: edit.old, new: edit.new })
      });
      if (!res.ok) {
        if (res.status === 409) throw new Error('This text appears more than once — edit it in the file');
        throw new Error(`Failed saving ${edit.path} (${res.status})`);
      }
      el.dataset.skmOrig = edit.rawNew;
    }

    siteEdits.clear();
    sectionRenames.clear();
    groupRenames.clear();
    catRenames.clear();
    workEdits.clear();
    labelEdits.clear();
    htmlEdits.clear();
    undoStack.length = 0;
    setStatus('Saved ✓');
    refreshBar();
  } catch (err) {
    setStatus(err.message || 'Save failed', true);
    refreshBar();
  }
}

saveBtn.addEventListener('click', saveAll);
undoBtn.addEventListener('click', () => {
  const fn = undoStack.pop();
  if (fn) fn();
  refreshBar();
});

document.addEventListener('keydown', e => {
  if (e.altKey && e.key.toLowerCase() === 'e') {
    e.preventDefault();
    setEditMode(!editOn);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    if (pendingCount() > 0) {
      e.preventDefault();
      saveAll();
    }
  }
});

let scanTimer = 0;
const scheduleScan = () => {
  clearTimeout(scanTimer);
  scanTimer = setTimeout(scan, 40);
};

window.addEventListener('popstate', scheduleScan);
const viewRoot = document.getElementById('view') || document.body;
new MutationObserver(scheduleScan).observe(viewRoot, { childList: true, subtree: true });

preloadData().then(scan);
