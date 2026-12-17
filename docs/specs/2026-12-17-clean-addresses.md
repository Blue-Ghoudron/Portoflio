# Clean addresses (no `#`)

## Why
The real pages for Google exist (`2026-12-17-real-pages-for-google.md`), but the menu still links to `#photography/gnawa`, so visitors see `#` in the address bar. SIMO wants the addresses clean: `/Portoflio/photography/gnawa/`.

## Goal
- Every link and the address bar use clean addresses:
  - `about/`, `photography/`, `design/`, `workshops/`, `<section>/<project>/`
  - a tab is a fragment on its project: `photography/gnawa/#qamoum` (a real anchor, so reload and share work)
  - the archive: `photography/archive/?genre=concert&year=2026`
  - L'Boulevard: `photography/boulevard/`, a room `photography/boulevard/#Band`
- Pages still change without reloading, as today (back/forward included).
- Reload and shared links work on GitHub Pages: every address above has a real page behind it.
- Old `#` links (Instagram, posters, QR codes, `MOVED` ids) still work: they turn into the clean address on load.

## Non-goals
- No change to how anything looks.
- The L'Boulevard rooms' own pages (`assets/boulevard/…`) and their photo `#` keys stay as they are.
- No custom 404 page in this pass.

## How (chosen: real paths with the History API)
- `index.html` gets `<base href="./">` (copies already have `../` / `../../`). A base is frozen when the page loads, so photos, scripts and `data/` keep loading after the address changes.
- The router reads the route from the path (minus the site root) instead of `location.hash`; `render()` runs on `popstate` and after a click.
- One click handler: a same-site link to a page (not a file) → `history.pushState` + `render()`, no reload. Ctrl/middle click keep their normal behaviour.
- All `href="#…"` in `index.html` become clean addresses; the code that compares `a.hash` with `location.hash` (menu toggle, tab scroll, `setActiveTab`, `syncSpy`) compares the clean address instead.
- `archive.js` writes `photography/archive/?…` instead of `#photography/archive?…`; the L'Boulevard frame writes `photography/boulevard/#<room>`.
- On load, an old `#route` is turned into its clean address (`history.replaceState`), `MOVED` included.
- Tab titles in the browser match the Google titles of the real pages (one naming rule), so the "keep the copy's title" trick goes.
- `scripts/static_pages.mjs`: drops the "add the `#` route" line; also makes `photography/archive/` and `photography/boulevard/` (the latter not in the sitemap, canonical → `assets/boulevard/`, so Google keeps one L'Boulevard).
- `llms.txt` links become clean addresses.
- Tests that open `#` views keep working through the old-link redirect; those that read `location.hash` after a click are updated (`flow.py`, `fa_archive.py`, `view.py`, `inline_edit_test.py`, `tools/inline-edit.js`, `tools/pages.js` checked one by one).

## Other ways considered
- **Plain links to the real pages, no router change:** much less code, but every click is a full page load: the photo reveal replays, the open side panel resets, the exhibition frame reloads. Rejected (SIMO asked to keep it smooth).
- **Keep `#`:** Google is already covered. Rejected by SIMO.

## Steps
1. This spec (SIMO approves).
2. `<base>` + router on paths + click handler + old-link redirect; `index.html` links.
3. Archive, L'Boulevard frame, titles, `static_pages.mjs`, `llms.txt`.
4. Tests updated; quick checks + `flow.py` (full run: it touches every link).
5. agy reviews, SIMO says go, push.
