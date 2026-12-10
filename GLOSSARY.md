# Glossary

The words used for this site, and their names in the code. One line per word. Use the word on the left when you talk about the site.

- **section**: one of the three parts of the portfolio: Photography, Design, Workshops. Code: an entry of `WORK` (`sid`).
- **group**: a heading in a section's menu that holds pages, like Music or Places. Code: `group:`.
- **page**: one project in a section, with its own address `#<section>/<page>`. Code: an entry of `projects` (`pid`); the code also says "project".
- **tab**: a series inside a page, with its own heading and address `#<section>/<page>/<tab>`. Code: `cats`; the code also says "category" and "series".
- **poster page**: a Design page that shows posters, not photos. Code: `poster:true`.
- **menu photo**: the small picture next to a page or tab in the side menu. Code: `th`; file `assets/home/t/<id>.jpg`.
- **hidden photo**: a photo taken off the site but kept in the page editor. Code: `hid:[…]` in `WORK`, `hidden` in `data/photos.json`.
- **Selected work**: the ordered list of best images of a section; the home page shows the first six. Code: `SELECTED`; for Photography also `featured`.
- **info line**: the short line under a page's or tab's title (place, date). Code: `info:`. The longer text under it is the **bio** (`bio:`).
- **camera line**: the caption with a photo's file name, time and camera settings. Code: `LABELS` in `assets/home/labels.js`.
- **web copy**: the 1600 px file of an image that the site shows. File: `assets/home/<id>.jpg`.
- **small copy**: the smaller file of an image: 600 px for a photo (Selected work, the archive), 1000 px for a poster (the home page, `#design`). File: `assets/archive/t/<id>.jpg`; the code says "thumb".
- **archive**: the view of every photograph with filters, at `#photography/archive`. Code and docs: "F.A" (Filter Ability), `assets/archive/`, `data/`.
- **record**: the facts of one photo in the archive (date, place, event). Code: one line of `data/photos.json`.
- **exhibition**: the L'Boulevard pages, shown inside a frame on the homepage. Code: `boulevard:true`, folder `assets/boulevard/`. Its first page is the **hub**.
- **room**: one page of the exhibition. Code: `doors`, a list of title and folder. Connection is in folder `Band`, Movement in `Movement`, Faces and Eyes in `Faces`.
- **viewer**: the full-screen view that opens when you click a photo. Code: `#lb` on the homepage ("lightbox"), `#viewer` in a room.
- **page editor**: the local tool that orders, hides, adds and removes a page's photos. File: `tools/pages.html`.
- **tagging page**: the local tool that edits the records of the archive. File: `tools/tag.html`.
