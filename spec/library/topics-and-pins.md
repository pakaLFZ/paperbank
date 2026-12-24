# Topics and pins

## Demand

- "add feature of pin, and folder option, where the folder is we can auto classify papers based on topic, and we spread them like bulletpoints, thus we can have a mindmap like distribution of papers, or show it as expandable bulletpoints, or like folders. add such new panel among libary and notes. follow existing design logic. use impeccable and ui sdk. plan first, then implement. again, minimalistic industrial design with amazing animation that is smooth and quiet. do not have subtitle or numbers representing number of items in a set which I dont care" *(user, 2026-12-04)*

- "merge similar topics like cavity, pores, etc. for cavity, name it cavity" *(user, 2026-12-04)*
- "also when I pin a paper its not showign on the top, check if this is due to search bar empty but still in search mode" *(user, 2026-12-04)*
- "the mindmap allow right click to drag as well" *(user, 2026-12-04)*
- "the mindmap dont have line, add line" *(user, 2026-12-19)*
- A reader of paperbank asks to sort the papers in the mind map with Claude, but the folders are made automatically and cannot be changed; their literature is mixed, and there is no manual classification, or one Claude can control *(passed on by the user as a chat screenshot in Chinese, 2026-12-25)*. This replaces the earlier rule that no person files a paper into a folder.
- "ideally u add ui for manual map editing rename and stuff design it clearly" *(user, 2026-12-25)*

## Behaviour

- The top bar reads Library, Topics, Notes. Topics (`/topics`) shows the whole library sorted into folders by topic, two levels deep, with no counts and no subtitles anywhere.
- **Hand-made folders** come first, in the order they were made. A person or an agent files a paper in a folder named by its path, levels joined by "/" (`Batteries/Cathodes`), as deep as wanted, in any script; a folder may hold papers and folders. A folder lasts, empty or not, until it is removed. Spellings that differ only in case are one folder. A filed paper leaves its automatic folder; unfiled, it goes back to it. The whole library is grouped and the filed papers then taken out, so filing one never reshuffles the other automatic folders. File every paper and nothing is automatic.
  - Reader: a library row pointed at offers File in a folder (type a new path or pick a folder; Sort automatically takes the paper out again). In the Folders view a hand-made folder has Rename or move (its whole path is edited) and Remove beside its path; removing deletes no paper: the papers go to the folder above, and from a top folder back to the automatic sorting.
  - Editing the map: a folder or paper pointed at (or focused) shows a menu button at its outer end; a right click that does not drag, or the Menu key, opens the same menu. A folder: Rename (F2; the name becomes a field where it stands, Enter or leaving saves, Escape keeps), New folder inside, Move to..., Remove folder; a paper: Move to..., Sort automatically. New folder stands beside Fit, and in the menu of the empty map; a new folder opens with its name selected.
  - Dragging a folder or a paper onto a folder puts it there; onto Library, a folder goes to the top and a paper back to the automatic sorting. The source dims, the target is ringed, and the name beside the pointer says what letting go does. A place that would change nothing is no target; Escape lets go; the wheel still pans. By touch, dragging a node does nothing: use the menu.
  - An automatic folder can be edited like any other: its whole top folder is written down as it stands and becomes the reader's own (Keep as my folder does only that). Everything else stays where it is: each top folder keeps its side and its turn for the visit.
  - An automatic folder with the name of a hand-made top folder is shown as "Name (automatic)", so the two are told apart.
  - Every edit on the Topics page is written at once and says what it did, with Undo; Ctrl+Z takes edits back one after another, last first. No edit asks for confirmation, except Remove in the Folders view.
  - Agents: `paperbank folder list | make | file | unfile | rename | remove | apply`, and the MCP tools `folder_list`, `folder_file`, `folder_apply`. `list` gives the papers filed nowhere with title, year and tags; `apply` files a whole tree at once, all of it or none; `--replace` drops earlier filings first.
  - An open Topics page follows each change as it is made, by whoever made it.
- The other folders are made by paperbank: each paper is described by its title, abstract, analysed claims and tags; papers that share them are grouped (spherical k-means, about the square root of a third of the library as top folders, at most 12; a folder of 14 papers or more is split again, into the square root of half its papers, at most 5); each folder is named by the tag or title phrase most particular to it, spelled as the papers spell it (MOF, CO2, AiiDA). The same library always gives the same folders. A paper sits in exactly one topic folder.
- Merged topics: words and phrases that mean one topic are joined under one name, e.g. Cavity = cavity, pore, porous, porosity, pocket, void, free volume, accessible volume, empty space. They count as one word when papers are grouped, a paper that names any of them in its title, abstract or tags counts as naming the topic, and every top folder where at least 40% of the papers name it (and at least 1.5 times as often as the whole library does) becomes part of one top folder under that name. The merges are a reader setting in `notes.db` (`settings`, key `topic_merges`), not policy: a policy change would mark every analysis stale. `paperbank topics --merge Cavity pore porous ...`, `--unmerge Cavity`.
- Pinned papers form a Pinned folder ahead of the topics, newest pin first.
- One control above the page, a segmented control (View: Map, Links, Outline, Folders), switches between three ways of showing the same folders, and Links, the map of papers that cite each other (`links-map.md`); the choice is in the address (`?view=`). Switching moves each top folder's name from where it stood to where it stands in the new view (a view transition), so the eye follows the folder.
  - **Map**: a mind map. Library in the middle, the top folders dealt right and left in turn as branches, so opening one never sends another across. Pressing a folder opens or closes its branch: the new branch grows out of its parent while the rest of the map glides to make room; the curves follow. Every folder and paper is joined to its parent by a curve, in every browser and in the desktop app: a curve's shape is the path's `d` attribute, and its glide is a script tween over the same 380 ms and ease as the folders (`web/src/topics/MapView.tsx`, `MapLinks`), never the CSS `d` property, which WebKit (Safari, the macOS app) does not know, so there every curve had no length and the map showed no lines. Papers are leaves; pressing one opens it in the reader. Drag pans (left button on the empty map, right button anywhere, with no context menu), the wheel pans, Ctrl or pinch zooms around the pointer; Fit (corner button, or a double-click on the empty map) frames the open map. An opened branch that would fall outside the view is brought into it.
  - **Outline**: expandable bullet points (UI SDK Tree): folders open and close with their height animating, arrow keys move and open, Enter opens a paper. Map and Outline share which folders are open.
  - **Folders**: folder tiles; pressing one goes into it, its name standing in the path above (Topics / In situ XRD / Gate opening); the papers of a folder are library rows with the same row actions as the Library. Going into a folder or back out of it has no motion: no view transition, and the rows do not fade in; the new folder stands at once ("the topics tab, folder, when entering and leaving folder, remove animation" *(user, 2026-12-19)*).
- Pin: a library row pointed at offers Pin (Unpin when pinned) beside delete, rename and cite. Pinned papers lead the Library under the heading Pinned, whatever kind of document they are: a supplement pinned from a search result stays there when the search is cleared, though the unsearched Library lists no supplements otherwise. The pin is kept in `notes.db` (`pins`), so every browser and port sees it; `PATCH /api/paper/<id>` with `{pinned}`.
- Agents: `paperbank topics` prints the same folders with paper ids and titles; `paperbank pin <id> [--off]`.
- Motion is quiet: 200 to 400 ms, the app's ease (cubic-bezier(0.16, 1, 0.3, 1)), nothing bounces; with reduced motion nothing moves, states still change.

## Never

- Counts beside folders, subtitles under titles.
- An edit kept on an automatic folder as such: it is computed again whenever the papers change, so the edit would be lost. The folder becomes the reader's own instead.
- Automatic folders grouped from the unfiled papers only: every paper filed regrouped the rest, and the map changed under the hand.
- The map's menu rendered inside the map's element: React hands a portal's presses to its parents, the map took them for a pan, and no item could be clicked.
- A paper in two folders.
- Topic merges in `policy.json` (its digest dates every analysis, so a merge would mark them all for analysing again).
- A map curve drawn by the CSS `d` property: WebKit draws nothing.
- Folder names from body text alone (words like "lowering" or "accessible" named folders in the first try): names come from tags and title phrases.

## Status

- Met in the code. Folder names are as good as the tags and titles allow; unanalysed papers are grouped by title and abstract only.
- Map lines (2026-12-19): in headless WebKit 27.2 every curve had length 0 (`CSS.supports("d", ...)` is false there), in Chromium 148 px; with the attribute and the tween, checked in both.

## Where it lives

- `src/paperbank/filing.py` (core: hand-made paths to a tree), `src/paperbank/notes/filing.py` (`folders` and `filed` in `notes.db`, `/api/folders`; every write answers with the edit that undoes it), `src/paperbank/cli/folder.py`, `src/paperbank/transfer.py` (a paper copied to another library keeps its folder).
- `src/paperbank/topics.py` (core: grouping and naming), `src/paperbank/notes/folders.py` (index.db to documents, kept until they change), `src/paperbank/notes/routes.py` (`GET /api/topics`, `PATCH /api/paper/<id>` pinned, pinned first in `/api/library`), `src/paperbank/notes/db.py` (`pins`), `src/paperbank/cli/topics.py`.
- `web/src/topics/` (`TopicsPage.tsx`, `MapView.tsx`, `mapLayout.ts`, `OutlineView.tsx`, `FolderView.tsx`, `FolderTools.tsx`, `model.ts`; editing: `folderEdits.ts`, `useFolderEdits.ts`, `useUndo.ts`, `useNodeDrag.ts`, `MapMenu.tsx`, `MapNodeView.tsx`), `web/src/library/PaperRow.tsx` (Pin), `web/src/library/FileButton.tsx` and `FolderPicker.tsx`, `web/src/library/LibraryPage.tsx` (Pinned), `web/src/ui/TopBar.tsx`, `web/src/styles.css` (tree, segmented control, map, view transitions).

## References

- Vercel Labs, UI SDK (Tree, SegmentedControl, Button; "Make it agent-ready": every control named): https://github.com/vercel-labs/ui, https://ui-sdk.dev/docs
- Spherical k-means for text: Dhillon and Modha, "Concept decompositions for large sparse text data using clustering", Machine Learning 42, 143-175 (2001), https://doi.org/10.1023/A:1007612920971
- k-means++ seeding: Arthur and Vassilvitskii, SODA 2007, https://dl.acm.org/doi/10.5555/1283383.1283494
- View Transitions: https://www.w3.org/TR/css-view-transitions-1/

## Checks

- `pytest -q tests/test_topics.py` (same papers give the same folders; every paper in one folder; names from tags; pins kept, listed first and taken off; `/api/topics`).
- `pytest -q tests/test_folder.py` (paths and trees; filed, renamed, removed and applied by CLI, HTTP and MCP; the rest still sorted; every edit undone exactly; an event for each change; a copied paper keeps its folder); `node --test web/src/topics/folderEdits.test.mjs`.
- `cd web && pnpm build`.
