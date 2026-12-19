# Topics and pins

## Demand

- "add feature of pin, and folder option, where the folder is we can auto classify papers based on topic, and we spread them like bulletpoints, thus we can have a mindmap like distribution of papers, or show it as expandable bulletpoints, or like folders. add such new panel among libary and notes. follow existing design logic. use impeccable and ui sdk. plan first, then implement. again, minimalistic industrial design with amazing animation that is smooth and quiet. do not have subtitle or numbers representing number of items in a set which I dont care" *(user, 2026-12-04)*

- "merge similar topics like cavity, pores, etc. for cavity, name it cavity" *(user, 2026-12-04)*
- "also when I pin a paper its not showign on the top, check if this is due to search bar empty but still in search mode" *(user, 2026-12-04)*
- "the mindmap allow right click to drag as well" *(user, 2026-12-04)*
- "the mindmap dont have line, add line" *(user, 2026-12-19)*

## Behaviour

- The top bar reads Library, Topics, Notes. Topics (`/topics`) shows the whole library sorted into folders by topic, two levels deep, with no counts and no subtitles anywhere.
- The folders are made by paperbank, not by a person: each paper is described by its title, abstract, analysed claims and tags; papers that share them are grouped (spherical k-means, about the square root of a third of the library as top folders, at most 12; a folder of 14 papers or more is split again, into the square root of half its papers, at most 5); each folder is named by the tag or title phrase most particular to it, spelled as the papers spell it (MOF, CO2, AiiDA). The same library always gives the same folders. A paper sits in exactly one topic folder.
- Merged topics: words and phrases that mean one topic are joined under one name, e.g. Cavity = cavity, pore, porous, porosity, pocket, void, free volume, accessible volume, empty space. They count as one word when papers are grouped, a paper that names any of them in its title, abstract or tags counts as naming the topic, and every top folder where at least 40% of the papers name it (and at least 1.5 times as often as the whole library does) becomes part of one top folder under that name. The merges are a reader setting in `notes.db` (`settings`, key `topic_merges`), not policy: a policy change would mark every analysis stale. `paperbank topics --merge Cavity pore porous ...`, `--unmerge Cavity`.
- Pinned papers form a Pinned folder ahead of the topics, newest pin first.
- One control above the page, a segmented control (View: Map, Outline, Folders), switches between three ways of showing the same folders; the choice is in the address (`?view=`). Switching moves each top folder's name from where it stood to where it stands in the new view (a view transition), so the eye follows the folder.
  - **Map**: a mind map. Library in the middle, the top folders dealt right and left in turn as branches, so opening one never sends another across. Pressing a folder opens or closes its branch: the new branch grows out of its parent while the rest of the map glides to make room; the curves follow. Every folder and paper is joined to its parent by a curve, in every browser and in the desktop app: a curve's shape is the path's `d` attribute, and its glide is a script tween over the same 380 ms and ease as the folders (`web/src/topics/MapView.tsx`, `MapLinks`), never the CSS `d` property, which WebKit (Safari, the macOS app) does not know, so there every curve had no length and the map showed no lines. Papers are leaves; pressing one opens it in the reader. Drag pans (left button on the empty map, right button anywhere, with no context menu), the wheel pans, Ctrl or pinch zooms around the pointer; Fit (corner button, or a double-click on the empty map) frames the open map. An opened branch that would fall outside the view is brought into it.
  - **Outline**: expandable bullet points (UI SDK Tree): folders open and close with their height animating, arrow keys move and open, Enter opens a paper. Map and Outline share which folders are open.
  - **Folders**: folder tiles; pressing one goes into it, its name standing in the path above (Topics / In situ XRD / Gate opening); the papers of a folder are library rows with the same row actions as the Library. Going into a folder or back out of it has no motion: no view transition, and the rows do not fade in; the new folder stands at once ("the topics tab, folder, when entering and leaving folder, remove animation" *(user, 2026-12-19)*).
- Pin: a library row pointed at offers Pin (Unpin when pinned) beside delete, rename and cite. Pinned papers lead the Library under the heading Pinned, whatever kind of document they are: a supplement pinned from a search result stays there when the search is cleared, though the unsearched Library lists no supplements otherwise. The pin is kept in `notes.db` (`pins`), so every browser and port sees it; `PATCH /api/paper/<id>` with `{pinned}`.
- Agents: `paperbank topics` prints the same folders with paper ids and titles; `paperbank pin <id> [--off]`.
- Motion is quiet: 200 to 400 ms, the app's ease (cubic-bezier(0.16, 1, 0.3, 1)), nothing bounces; with reduced motion nothing moves, states still change.

## Never

- Counts beside folders, subtitles under titles.
- A paper filed by a person into a folder (the folders are computed; only pins are personal).
- Topic merges in `policy.json` (its digest dates every analysis, so a merge would mark them all for analysing again).
- A map curve drawn by the CSS `d` property: WebKit draws nothing.
- Folder names from body text alone (words like "lowering" or "accessible" named folders in the first try): names come from tags and title phrases.

## Status

- Met in the code. Folder names are as good as the tags and titles allow; unanalysed papers are grouped by title and abstract only.
- Map lines (2026-12-19): in headless WebKit 27.2 every curve had length 0 (`CSS.supports("d", ...)` is false there), in Chromium 148 px; with the attribute and the tween, checked in both.

## Where it lives

- `src/paperbank/topics.py` (core: grouping and naming), `src/paperbank/notes/folders.py` (index.db to documents, kept until they change), `src/paperbank/notes/routes.py` (`GET /api/topics`, `PATCH /api/paper/<id>` pinned, pinned first in `/api/library`), `src/paperbank/notes/db.py` (`pins`), `src/paperbank/cli/topics.py`.
- `web/src/topics/` (`TopicsPage.tsx`, `MapView.tsx`, `mapLayout.ts`, `OutlineView.tsx`, `FolderView.tsx`, `model.ts`), `web/src/library/PaperRow.tsx` (Pin), `web/src/library/LibraryPage.tsx` (Pinned), `web/src/ui/TopBar.tsx`, `web/src/styles.css` (tree, segmented control, map, view transitions).

## References

- Vercel Labs, UI SDK (Tree, SegmentedControl, Button; "Make it agent-ready": every control named): https://github.com/vercel-labs/ui, https://ui-sdk.dev/docs
- Spherical k-means for text: Dhillon and Modha, "Concept decompositions for large sparse text data using clustering", Machine Learning 42, 143-175 (2001), https://doi.org/10.1023/A:1007612920971
- k-means++ seeding: Arthur and Vassilvitskii, SODA 2007, https://dl.acm.org/doi/10.5555/1283383.1283494
- View Transitions: https://www.w3.org/TR/css-view-transitions-1/

## Checks

- `pytest -q tests/test_topics.py` (same papers give the same folders; every paper in one folder; names from tags; pins kept, listed first and taken off; `/api/topics`).
- `cd web && pnpm build`.
