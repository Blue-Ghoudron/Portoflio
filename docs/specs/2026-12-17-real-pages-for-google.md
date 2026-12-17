# Real pages for Google

## Why
Google ignores everything after `#`, so it sees the homepage as one page (plus the 5 L'Boulevard pages). SIMO wants each part of the site findable on its own.

## Goal
- One real address per view: `about/`, `photography/`, `design/`, `workshops/`, and one per project, e.g. `photography/gnawa/` (16 pages; L'Boulevard already has real pages).
- Each has its own title, description, canonical link and share card text, written only from facts already in `WORK` / `SITE` (names, info lines, tab names). No invented text.
- A visitor landing there sees the same site, opened on that view.
- All of them in `sitemap.xml`.

## Non-goals
- No change to how the site looks or works on the main address.
- Old `#` links keep working; no change to the side menu links in this pass.
- Archive (`#photography/archive`) gets no page: its filters make it many views.

## How (chosen: generated copies)
- `scripts/static_pages.mjs` (node, no dependencies, like `fa_migrate.mjs`) reads `index.html`, takes `WORK` and `SITE`, and writes `<path>/index.html` for each view: a copy of `index.html` with `<base href="../">` / `../../` (so every photo, script and data file still loads), its own `<title>` and meta tags, and a first line that opens the view (adds the `#` route to the address when it has none).
- Links clicked there lead to the main address (`/Portoflio/#…`), so after the first click the visitor is on the normal site.
- Each copy starts with a "made by scripts/static_pages.mjs, don't edit" note. They go stale when `index.html` changes (page editor saves too), so: rerun the script before every push; a check (`node --test`) fails when a copy is out of date, so GitHub's tests catch a forgotten rerun.

## Other ways considered
- **Switch the whole site from `#` to real paths:** GitHub Pages can't route paths to one file except through `404.html`, which answers with a 404 status, and Google drops those. Rejected.
- **Small text-only pages that point into the site:** Google would index thin pages and visitors land on a page that isn't the site. Rejected.

## Steps
1. This spec (SIMO approves).
2. Script + the 16 pages; check Gnawa, Design and About locally.
3. Sitemap gets the 16 addresses; `index.html` gets its own canonical link.
4. The stale-copy check in `node --test`.
5. agy reviews, then push; SIMO resubmits the sitemap in Search Console.
