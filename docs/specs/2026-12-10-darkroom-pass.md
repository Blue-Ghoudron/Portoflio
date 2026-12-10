# Darkroom pass (beads epic pf-tdr)

SIMO picked option A on 2026-12-10 ("go with A"): bring ideas from his saved favourites (Refs/) into the site without changing its layout. Night/film-viewfinder mood, taken from Darkroom Photo (Behance), Egor Metzler's hover blur and Nero's pixel loading. Ideas only, no cloned code or assets.

## What changes (all in `index.html`)

1. **Hover blur** (pf-tdr.1): on a mouse/trackpad, hovering a grid photo blurs the others (4 px) as well as dimming them. Touch screens: unchanged.
2. **Pixel loading** (pf-tdr.2): until a grid photo has loaded, its frame shows chunky grey pixel blocks that shimmer, then the photo fades in over them. SIMO (2026-12-10): "make it color match the pic". So each photo shows its own colours as 8 blocks across, from `assets/home/pix.js` (`scripts/pix.py`, re-run after adding photos), still, no shimmer. A photo missing from pix.js falls back to the grey 16×16 random pattern, tiled 12 px a block, which shimmers. Reduced motion: the blocks don't move. List view: no pattern.
3. **Viewfinder viewer** (pf-tdr.3): the full-screen viewer gets corner marks that hug the photo, 10 px outside it (SIMO: "make the cam edge fit the pic not the whole page") and a readout line: `● REC 0012 / 0041 · IMG_9433 · 20:01:33 · 1/160 s · f/1.8 · ISO 640`. The red is for the REC dot and the counter only. The camera line is the same `labels.js` text as before. The dot blinks, except with reduced motion.

4. **Photo names** (bug found by SIMO): photos from pages with tabs (Concerts, Rooftop Sessions...) were named "L'Boulevard" in the viewer and linked there. They now carry their tab's name and link to that tab.

## Not in this pass

- The archive grid (`assets/archive/`) and the L'Boulevard rooms keep their own look.
- Story pages (B) and the mouse-trail front door (C) come later, if SIMO asks.

## Check

`tests/flow.py` (its viewer test now expects the 4-digit counter), plus before/after screenshots in `tests/screens/pf-tdr/`.
