# LESSONS

How the site and its tools broke, and how to avoid it next time. Read before debugging; add a block after fixing a tricky bug.
Newest on top. One block per lesson: **broke** → **why** → **fix** → **check** (how to see it works) → **avoid**. The rule that comes out of a lesson goes in `AGENTS.md`; SIMO's preferences go in memory, not here.

---

**2026-12-15 · Claude's copy served on the main folder's port**
- **Broke:** `python3 scripts/serve.py` in `Portoflio-claude` served on 8026, the main folder's port, not 8027. Claude told SIMO "8027" without checking, and SIMO's screenshot showed 8026.
- **Why:** only the tests knew the port map (claude 8027, agy 8028); `serve.py` always fell back to 8026. `AGENTS.md` made it sound like every copy picked its own port.
- **Fix:** `serve.py` reads its folder name and takes that copy's port (`PORTS` map, same as `tests/view.py`); a port typed after it still wins.
- **Check:** run `python3 scripts/serve.py` with no port in a copy; the first line must say `localhost:8027` (claude), `8028` (agy) or `8026` (main). Then `~/.venvs/playwright/bin/python -I tests/serve_test.py` → `FAILS: none`.
- **Avoid:** before telling SIMO a port, path or command, read the code that decides it; a doc can be wrong.

**2026-12-15 · Every grid photo had empty alt text**
- **Broke:** all photos in the page grids had `alt=""`, so screen readers and Google got nothing.
- **Why:** a stray quote in `grid` (index.html): `alt=""${p.name}…"` closed the alt at once and left the name as junk attributes.
- **Fix:** one quote removed: `alt="${p.name}, photo ${i + 1}"`.
- **Check:** open a page (e.g. `#photography/gnawa`) and inspect a grid photo: alt reads "Gnawa, photo 1". In a script: every `.grid figure img` has a non-empty `alt`.
- **Avoid:** after editing a template string with HTML attributes, check the quotes pair up, and look at the result in the browser's inspector.

**2026-12-14 · agy never got the site's rules**
- **Broke:** agy worked without the branch, test and data rules.
- **Why:** the repo had a real `CLAUDE.md` and no `AGENTS.md`/`GEMINI.md`; agy reads those two.
- **Avoid:** `AGENTS.md` is the one real file; `CLAUDE.md` and `GEMINI.md` are links to it. Edit only `AGENTS.md`.

**2026-12-14 · Phone screenshots waited forever**
- **Broke:** `tests/visual.py` timed out on every view at 390 px.
- **Why:** it waited for every image "above the fold", including the closed side menu's lazy photos, which sit off screen and never load.
- **Avoid:** wait only for images that are visible: width > 0 and inside the viewport on both axes.

**2026-12-14 · "What's next" gave finished work**
- **Broke:** `bd ready` / `bd list` showed tasks that were already done (pf-qsm.10, .35).
- **Why:** fixes were made without closing their task.
- **Avoid:** close the task in the same session as the fix (`bd close <id> --reason "..."`). Check the code before trusting an old open task.

**2026-12-14 · A kill command killed its own shell**
- **Broke:** `pkill -f "serve.py 8027"` ended the whole Bash command (exit 144), so the next steps never ran.
- **Why:** `-f` matches full command lines, and the running shell's own line contained the same text.
- **Avoid:** stop a server by its saved PID, or let the script that started it stop it (`tests/view.py` does).

**2026-12-14 · A branch looked unsafe to delete**
- **Broke:** `git branch -d Test-Fix` refused, and the rest of the command chain stopped.
- **Why:** the local branch was ahead of its GitHub copy, even though all of it was already in `Portfolio`.
- **Avoid:** check `git merge-base --is-ancestor <branch> Portfolio` (and `git log Portfolio..origin/<branch>`) first; if both are clean, `-D` loses nothing.

**2026-12-14 · Notes edit silently did nothing**
- **Broke:** an update to `All-Portfolio/STATUS.md` changed nothing and reported no error.
- **Why:** agy had rewritten the file meanwhile; the text-replace found no match and moved on.
- **Avoid:** re-read shared notes right before editing them; make scripted replaces fail loudly when the text isn't found.

**2026-12-14 · A chat hit the usage limit with no handoff**
- **Broke:** the work and the next step were lost; "hand off" came too late to run.
- **Why:** once the limit hits, the agent can't write anything.
- **Avoid:** a Stop hook (`~/.claude/hooks/handoff.py`) rewrites `~/.claude/HANDOFF.md` after every reply; read it after a cut chat.

**2026-12-14 · A red test can't stop a bad publish**
- **Broke:** nothing yet; a trap to know.
- **Why:** GitHub Pages publishes straight from the `Portfolio` branch ("legacy" mode), so the GitHub test runs beside the publish, not before it.
- **Avoid:** run the quick test and `tests/visual.py` before every push; a red ✗ on GitHub means fix at once.
