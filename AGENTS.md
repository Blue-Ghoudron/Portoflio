# AGENTS.md

Rules for every agent working in this repository: Claude Code (reads it as `CLAUDE.md`) and Antigravity / agy (reads it as `GEMINI.md`). Both names are links to this file: always edit `AGENTS.md`.

SKIMART portfolio (Ghoujlami Mohamed, photographer / visual artist, Casablanca): a static site in plain HTML, CSS and JS. No build step, no package manager, no dependencies.

## Run and test

```bash
python3 scripts/serve.py [port]    # from the repo root (same as `python3 -m http.server`, plus saving for tools/); no port = this copy's own port
```

One port per copy, so copies never clash: `Portoflio` 8026, `Portoflio-claude` 8027, `Portoflio-agy` 8028. `scripts/serve.py`, `tests/view.py` and `tests/visual.py` pick their copy's port by themselves.

Always serve over http, not `file://`: the homepage reads the L'Boulevard iframe's document to sync themes, and browsers block that on `file://`.

```bash
~/.venvs/playwright/bin/python -I tests/flow.py [base-url]    # default http://localhost:8026/; exit 1 + FAILS list on any break
```

`tests/flow.py` clicks every menu link, the CTA, About, logo, burger, theme switch and photo viewer, every room inside the L'Boulevard frame, and every Boulevard page's nav, theme and handles, at 390, 820 and 1440 px (the three sizes run at the same time, about 3.5 minutes; `flow.py <base-url> mobile` runs one; run no other browser test beside it, or its reloads time out). It is the full test: **run it only when the user asks for the full test.**

The user's rule (10.12.2026): after a change, test only the thing just added or fixed, in the background; never a full run unless they ask. The quick test for each part (times measured 10.12.2026):

- `scripts/add_page.py` → `~/.cache/orbit-render/v/bin/python -I tests/add_page_test.py` (8 s, on a throwaway copy of the site)
- `tools/pages-core.js` → `node --test tests/pages.test.mjs` (under 1 s)
- `tools/pages.js`, `tools/pages.html` → `~/.venvs/playwright/bin/python -I tests/pages_tool.py [base-url]` (17 s, saves into a fake folder)
- `assets/archive/core.js`, `data/` → `node --test tests/fa_core.test.mjs tests/fa_data.test.mjs` (under 1 s)
- `assets/archive/archive.js` → `tests/fa_archive.py [base-url]` (16 s); `tools/tag.*` → `tests/fa_tag.py [base-url]` (9 s); both use the fake photos in `tests/fixtures/fa/`
- `scripts/serve.py` → `tests/serve_test.py` (4 s, on a copy of the site)
- `index.html` or a room → `~/.venvs/playwright/bin/python -I tests/view.py '<view>' [more views]` (about 10 s; a view is `#about`, `#photography/concerts/jazz` or `assets/boulevard/Band/index.html`; JS errors, failed requests, broken images, sideways scroll at 1440 and 390; starts the server itself)

Other checks are `tests/pf-qsm.<n>_*.py` (one per beads task); their reports are in `docs/reports/`. Screenshots go to the gitignored `tests/out/` and `tests/screens/`.


## Architecture

### Homepage: `index.html` (one file, clean-address router)
- All content lives in the `WORK` array: sections → projects → image ids. Image `<id>` is `assets/home/<id>.jpg` (resized to 1600 px). Projects with a `group` are nested under that group in the side menu. To add a project, add an entry and its images; nothing else.
- New or updated photo page from a Lightroom folder: `scripts/add_page.py` (one run: web copies, captions in `labels.js`, `WORK` entry, archive records; `Picks/` first). Its docstring has the arguments; the `portfolio-page` skill drives it.
- Clean addresses (spec `docs/specs/2026-12-17-clean-addresses.md`): `about/`, `<section>/`, `<section>/<project>/`, a tab `<section>/<project>/#<tab>`, `photography/archive/?…`, `photography/boulevard/#<room>`. Inside the code a route keeps its old shape (`photography/gnawa/qamoum`): `url()` turns it into an address, `routeOf()` turns an address or link back. Every page has a `<base>` (the site root, frozen at load), so files keep loading after `history.pushState`. A click on a site link → `pushState` + `render()`; back/forward → `popstate`. Old `#…` links are turned into the clean address on load (`MOVED` too).
- `render()` routes: `about`; `<section>/<project>` (photo or poster grid); `photography/boulevard[/<room>]`, which shows the L'Boulevard exhibition in an `<iframe>` (`assets/boulevard/<room>/index.html`). The project with `boulevard:true` appears in the menu as one link with an "exhibition" tag.
- Real pages (Google, reloads, shared links): `about/`, `<section>/`, `<section>/<project>/`, `photography/archive/`, `photography/boulevard/` are copies of `index.html` (own title, description, canonical, a deeper `<base>`; tab titles in `render()` follow the same rule) made by `node scripts/static_pages.mjs`, which also writes `sitemap.xml`. Never edit them; **rerun the script after any `index.html` change** (page editor saves and `add_page.py` too). `tests/static_pages.test.mjs` (in GitHub's `node --test`) fails when they are out of date. Spec `docs/specs/2026-12-17-real-pages-for-google.md`.
- Theme: `data-theme` on `<html>`, saved in localStorage `skm-theme`, else the system setting. While the exhibition is open, `body.lbv-on` switches the portfolio to the exhibition palette and follows its switch through a `MutationObserver` on the iframe's `<html data-theme>` (same origin only).
- Photo viewer: any `[data-zoom]` element opens the full-screen `#lb` viewer (arrows, swipe, click to zoom 2×).
- The design brief is `docs/briefs/Homepage Implementation Brief.txt`: photographer first, editorial, minimal; near-black / off-white. Don't invent project descriptions, clients or credits.
- Design ideas: first read the **Taste** table at the top of `../Refs/README.md` (SIMO's ★ references, his words, what is already on the site). Ideas only; never copy their code or photos.

### Map of `index.html` (search the name; line numbers drift)
- CSS: `<style>` at the top; poster rows `/* Design rows`, exhibition frame `/* L'Boulevard: an exhibition`, project index `/* Swiss project index`.
- HTML: side menu `<aside id="side">`, page area `<main id="view">`, viewer `#lb`.
- Data: `SELECTED` (Selected work), `WORK` (sections → pages → photos), `MOVED` (old addresses).
- Side menu: `row`, `tab`, `item`, `toggle`, `setOpen`, `foldLabel`, `setActiveTab`, `syncSpy`.
- Photo grid: `cap` (camera line), `SMALL` + `smaller` (small copies), `grid`, `pnav`, `settle` (photo reveal).
- Home page Selected work: `fill`, `preview`. Info line: `parseMeta`, `parseCatMeta`, `countLabel`. Page list: `projectIndex`.
- Router: `render()` (every view). Archive: `archive()` imports `assets/archive/archive.js`.
- Theme: `themeLabel`. Viewer: `place`, `closeLb`. Hover preview: `canHover`, `hidePrev`.

### Archive: `photography/archive/` (F.A, spec `docs/specs/2026-10-21-filter-ability.md`)
- Every photograph (homepage photo projects, Workshops, L'Boulevard rooms) in one view: genre first, then place / city / year / event / artist / client. A place is never a genre.
- Data in `data/`: `taxonomy.json` (genre tree; photos hold leaf ids only), `refs.json` (places, cities, events, artists, clients), `photos.json` (one record per line), `series.json` (the rooms, in room order). Unknown facts stay `null`; never invent them.
- Logic in `assets/archive/core.js` (pure, unit-tested), view in `assets/archive/archive.js` + `archive.css`, loaded by `render()` with `import()`. Filters live in the address (`photography/archive/?genre=concert&year=2026`): a genre change is a history step, ticking a box is not.
- Thumbnails `assets/archive/t/<id>.jpg`. A homepage photo gets its record and thumbnail from the page editor or `scripts/add_page.py`. A new room's photos: `node scripts/fa_migrate.mjs` (reads the rooms' captions, only appends missing records), then `~/.cache/orbit-render/v/bin/python -I scripts/fa_thumbs.py`.
- Tagging: `tools/tag.html` on the local server (not linked from the site) edits every field; Chrome/Edge save straight into `data/`, other browsers download the two files.
- Page editor: `tools/pages.html` on the local server (not linked) arranges a page's photos by hand: order, remove, menu photo, featured (home preview), add from files; "Layout · <section>" sets which page comes first in each section's menu (and the order of the groups); a page with tabs is listed by its name with its tabs under it (↳); Layout shows a page's tabs (and L'Boulevard's rooms, `doors`) right of it to order them; the page itself picks its menu photo, and each tab has its own menu photo. Saves go through `scripts/serve.py` (any browser; Chrome cannot pick a WSL folder), else a folder picked in Chrome/Edge. `tests/serve_test.py` checks what the server refuses, on a copy of the site. Text edits in `tools/pages-core.js` (`tests/pages.test.mjs`); `tests/pages_tool.py` saves into a fake folder. Spec `docs/specs/2026-10-26-page-editor.md`.

### Exhibition: `assets/boulevard/`
- Photos from L'Boulevard's Metal Day (20.09.2025 and 19.09.2026). The hub is `index.html` (one door per room). The rooms are `Movement/`, `Band/` (titled **Connection**) and `Faces/` (Faces and Eyes). Each room is a page with its own CSS and `images/`.
- Shared files: `theme.js` (light/dark, localStorage `lbv-theme`), `room.js` (every room's warped grids, QR tags and closer-look viewer; a room loads it at the end of its page) and `Band/assets/` (film grain, wireframe SVGs; other rooms use `../Band/assets/...`).
- Every page's `.pages` nav lists every page. A new room must be added to every nav and get a door on the hub. New rooms are built with the `lboulevard` skill (`~/.claude/skills/lboulevard`, images made from the Lightroom exports with `scripts/lbv.py`).
- Pages must work both standalone and inside the homepage iframe.
- Palette (keep it): wall `#251726`, ink/mat `#EEFFE5`, blue `#337aff` (small text `#3d81ff`). The light theme is a `:root[data-theme="light"]` token block in each page. Prints have a 41 px `#EEFFE5` mat.
- Pages are about the photographs, not the bands: no band name as a title. Only Faces tags people's Instagram handles. Say each fact once; the user dislikes repeated words.
- `TASKS.md` / `TASKS-phone.md` hold the history of past passes.

The photo sources in `C:\Users\ghouj\SKIMART` (`/mnt/c/...`) are read-only.

## Workflow

- **Lessons:** read `LESSONS.md` before debugging; after fixing a tricky bug or a tool trap, add one block there (broke → why → fix → check → avoid). The rule that comes out of it goes here; SIMO's preferences go in memory.
- **Roles (SIMO, 14.12.2026):** one agent builds, the other reviews; an agent never reviews its own work. By default Claude builds on `Claude-Edits` and agy reviews it on `agy-review` before the push to `Portfolio`; when agy builds on `agy-edits`, Claude reviews on a new `Claude-Review` branch made from it (delete it after the review). The review names the commits it read and lists problems, most important first.
- **Before a push to `Portfolio`:** the quick test of what changed, then `~/.venvs/playwright/bin/python -I tests/visual.py` (screenshots of 5 key pages compared with the approved ones in `tests/visual/`; after a change you meant, check the new shots in `tests/out/visual/`, then accept them with `--update`). GitHub runs the fast `node --test` tests on every push (`.github/workflows/tests.yml`); Pages still publishes from the branch, so a red ✗ there means fix it at once.
- Tasks live in **beads** (`bd list`, `bd ready`, `bd show <id>`), as a graph: a task can depend on others. The current plan is epic `pf-qsm` (tests, critique, redesign, fixes). Label `agent` = can run as a parallel subagent, read-only on the site (writes only `tests/<task-id>_*.py` and a report). Label `main` = done in the main session, because it edits the site or needs approval.
- Name every subagent or session after its task, e.g. `pf-qsm.4 Accessibility audit`.
- Specs go in `docs/specs/YYYY-MM-DD-<topic>.md` and are written before building.
- Order: plan → the user approves → implement → review → PR. Never merge without asking.
- Branches: `Portfolio` is the live branch (GitHub Pages). Worktrees: `Portoflio` (main folder) on `Portfolio`, `Portoflio-claude` on `Claude-Edits` (Claude's), `Portoflio-agy` on `agy-edits` (Antigravity's; `agy-review` is kept for its reviews). Finished work is pushed to `Portfolio` as a fast-forward, only after serving it locally (`scripts/serve.py`) and checking it in the browser. Feature branches (e.g. `Filter-Ability`) branch off `Portfolio`. Several Claude sessions often work in this folder at once: check `git status` before committing, and don't switch branches under another session's feet.
