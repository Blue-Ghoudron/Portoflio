import { readWork, editIndex, readLabels, writeLabels, bumpLabels } from './pages-core.js';

const TOKEN = document.querySelector('meta[name="skm-edit-token"]')?.content || '';
const IN_FRAME = window.self !== window.top;

let editOn = true;
let workCache = null;
let labelsCache = null;

// Pending changes
const workEdits = new Map();   // key: `${proj}|${cat}` -> { proj, cat, name?, bio?, imgs?, hid? }
const labelEdits = new Map();  // key: photoId -> newCaption
const htmlEdits = new Map();   // key: Element -> { path, old, new }
const undoStack = [];          // array of () => void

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
  return workEdits.size + labelEdits.size + htmlEdits.size;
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
  const parts = location.hash.slice(1).split('/').filter(Boolean);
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

function makeEditable(el, kind, initialText, onChange) {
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
    if (e.key === 'Enter' && kind !== 'proj-bio' && kind !== 'cat-bio') {
      e.preventDefault();
      el.blur();
    }
  });

  let beforeSnapshot = initialText;
  el.addEventListener('focus', () => {
    beforeSnapshot = el.innerText;
  });

  el.addEventListener('input', () => {
    const val = el.innerText;
    onChange(val);
  });

  el.addEventListener('blur', () => {
    const after = el.innerText;
    if (after !== beforeSnapshot) {
      const snap = beforeSnapshot;
      undoStack.push(() => {
        el.innerText = snap;
        onChange(snap);
      });
      refreshBar();
    }
  });
}

function wireHtmlText(el, path) {
  if (el.children.length > 0) return;
  const orig = el.textContent;
  if (!orig || !orig.trim()) return;
  makeEditable(el, 'html', orig, val => {
    if (val === orig) htmlEdits.delete(el);
    else htmlEdits.set(el, { path, old: orig, new: val });
    refreshBar();
  });
}

function findCategoryNameForBio(bioEl) {
  let prev = bioEl.previousElementSibling;
  while (prev) {
    if (prev.classList.contains('cat-head')) {
      return prev.querySelector('h3.cat')?.textContent.trim() || '';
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

  const view = document.getElementById('view');
  if (!view) return;
  const { sid, pid } = getRoute();

  // Home page
  const home = view.querySelector('section.home');
  if (home) {
    home.querySelectorAll('.intro .bio, .lbv-feat h2, .lbv-feat .meta-line').forEach(el => wireHtmlText(el, 'index.html'));
    return;
  }

  // About page
  const about = view.querySelector('section.proj.about');
  if (about) {
    about.querySelectorAll('.info, p, dd').forEach(el => wireHtmlText(el, 'index.html'));
    return;
  }

  // Project page
  const proj = view.querySelector('section.proj');
  if (!proj || proj.classList.contains('archive') || !pid) return;

  const h2 = proj.querySelector(':scope > h2');
  if (h2) {
    const origName = h2.textContent;
    makeEditable(h2, 'proj-name', origName, val => {
      const clean = val.trim();
      if (clean && clean !== origName) upsertWorkEdit(pid, '', { name: clean });
      refreshBar();
    });
  }

  const tools = proj.querySelector(':scope > .tools');
  let projBio = proj.querySelector(':scope > .bio');
  const wireProjBio = bioEl => {
    const origBio = [...bioEl.querySelectorAll('p')].map(p => p.textContent).join('\n');
    makeEditable(bioEl, 'proj-bio', origBio, val => {
      const clean = val.replace(/\r\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
      upsertWorkEdit(pid, '', { bio: clean });
    });
  };
  if (projBio) {
    wireProjBio(projBio);
  } else if (tools && !proj.querySelector('.skm-add-bio')) {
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

  proj.querySelectorAll(':scope > .bio').forEach(b => {
    if (b !== projBio) {
      const cat = findCategoryNameForBio(b);
      if (cat) {
        const origBio = [...b.querySelectorAll('p')].map(p => p.textContent).join('\n');
        makeEditable(b, 'cat-bio', origBio, val => {
          const clean = val.replace(/\r\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
          upsertWorkEdit(pid, cat, { bio: clean });
        });
      }
    }
  });

  proj.querySelectorAll('.grid').forEach(grid => {
    let catName = '';
    let prev = grid.previousElementSibling;
    while (prev) {
      if (prev.classList.contains('cat-head')) {
        catName = prev.querySelector('h3.cat')?.textContent.trim() || '';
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
      fetch('/index.html', { cache: 'no-store' }),
      fetch('/assets/home/labels.js', { cache: 'no-store' })
    ]);
    if (idxRes.ok) workCache = readWork(await idxRes.text());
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
    if (labelEdits.size > 0 || workEdits.size > 0) {
      const idxRes = await fetch('/index.html', { cache: 'no-store' });
      if (!idxRes.ok) throw new Error('Could not read index.html');
      let html = await idxRes.text();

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

      for (const edit of workEdits.values()) {
        html = editIndex(html, edit);
      }

      const putIdx = await fetch('/index.html', {
        method: 'PUT',
        headers: { 'X-Skimart-Save': '1', 'Content-Type': 'text/html; charset=utf-8' },
        body: html
      });
      if (!putIdx.ok) throw new Error(`Failed saving index.html (${putIdx.status})`);
      workCache = readWork(html);
    }

    for (const [el, edit] of htmlEdits.entries()) {
      const res = await fetch('/__edit-html', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Skimart-Save': '1',
          'X-Skimart-Token': TOKEN
        },
        body: JSON.stringify(edit)
      });
      if (!res.ok) throw new Error(`Failed saving ${edit.path} (${res.status})`);
      el.dataset.skmOrig = edit.new;
    }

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

window.addEventListener('hashchange', scheduleScan);
const viewRoot = document.getElementById('view') || document.body;
new MutationObserver(scheduleScan).observe(viewRoot, { childList: true, subtree: true });

preloadData().then(scan);
