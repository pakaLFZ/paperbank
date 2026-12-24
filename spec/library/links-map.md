# The Links map

## Demand

- "can u add a feature of automatically scan references see if there are papers linking each other and build a map, make this a new tab of the topics. consider give it flexiblilty for agents and humans (for the map). go do a research first see how people does it" *(user, 2026-12-25)*
- "make it look good with proper things like clustering, orr like obsidian with spring force, max link length, arrows like options pls" *(user, 2026-12-25)*
- "damn the look of the network looks ugly. also, use the right panel style of the right panel in the paperview state" *(user, 2026-12-25, of a first look with bright colours and black lines)*
- "the zoom logic need to improve as the zoom scrolls too fast and not smooth. right click or space + left click is pan", "with track pad support" *(user, 2026-12-25)*
- "consider make this link view a panel like setting panel so that it can have its own top row, which allows a list of tools e.g. search, open left or right panel", "also the link make straight line as default." *(user, 2026-12-25)*
- "it should also state the papers that are not in the paper bank, which, allows user to import them by open them up" *(user, 2026-12-25)*
- "u should also allow show orphans", "add an option to disable popular one is bigger" *(user, 2026-12-25)*
- "when dots are appearing, make them appear with fade one by one with animation quickly" *(user, 2026-12-25)*
- "u just need to make option the current icon only button remove the option word" *(user, 2026-12-25)*

## Behaviour

- Topics has a fourth view, **Links** (`/topics?view=links`, `&at=<paper>` opens it on one paper): every library paper that cites another one, or is cited by one, as a dot, joined by a line from the paper that cites to the paper it cites. It is a page of its own, as Settings is, with its own top row laid out as the reader's: the way back, Options (an icon, the left pane) and, at the right, Find a paper (`/`), Arrows, Order by year, Fit to view, and the right pane's button in the corner.
- **Finding links.** Nothing is asked of the network. A link is found in two ways, and scanned again whenever a paper is added or changes:
  - the reference list the registry (Crossref) gave with the paper, by DOI (`by: list`);
  - the paper's own text (`by: text`, with the page), for papers whose registry record lists no references or leaves some without a DOI: a library paper's DOI, or its title when the words around it also name its first author or its year; a title under 60 letters needs both. The first page is not read (it prints the paper's own title, and publishers' related articles). A paper is never linked to one dated more than a year after it, nor to another copy of the same title.
- **Clusters.** Papers that link among themselves are grouped (Louvain, on the links alone) and each group of four or more is named as the topic folders are. The eight largest have a colour of their own (muted, told apart also by colour-blind readers, and kept when another cluster grows past), the rest are grey; a cluster's name stands over it, so colour never says it alone. The same links always give the same clusters.
- **The look** is quiet: hairlines in the group's colour within a group and grey between groups, a breath of the group's colour on the ground under it, names over the groups and not on them. The lit paper's links are drawn in its own colour, with arrow heads.
- **The graph moves** as in Obsidian: papers push each other apart, links are springs, clusters gather. Papers that come onto the map fade in quickly one after another, the oldest first. A dragged paper pulls its neighbours along and stays where it is put, marked by a ring; Let it move gives it back to the springs. A paper cited by more of the library is a larger dot.
- **Moving about.** Dragging with the right or the middle button, with Space and the left button, or with the left button on the empty map, pans. A mouse wheel zooms about the pointer, about 13 % a notch, gliding, and a wheel spun fast never leaps. On a trackpad two fingers pan and a pinch zooms (Chromium's Ctrl + wheel, WebKit's gesture events). Arrow keys, + and -, and 0 do the same from the keyboard; a double click on the empty map fits it.
- Pointing at a paper lights it, the papers it is linked to and the lines between; the rest fade. Its title stands beside it. A click selects it. A double click opens the paper in the reader, a right click its menu. Names (first author and year) appear as the map is zoomed in, the most cited first, never over one another.
- **The right pane** is the reader's own (`Pane`): the selected paper as the open card (Open, Link to..., Only its links, Let it move, Close), then what it Cites and is Cited by as compact cards, each going to that paper, with a menu: Show in the paper (the page that cites it, when the text gave it), Add a label, Remove link.
- **Not in your library**: under them, and alone when no paper is selected, the works cited here that the library does not hold, the most cited by the library first. Pointing at one lights the papers that cite it; pressing it opens its publisher's page (doi.org), and Add paper takes the saved PDF, which then joins the map. They come from the registry's lists, so a work without a DOI is not among them; one held under another DOI is known by its title.
- **Options** (the left pane; open at first where the window is wide, then as last left), kept on the device, with Restore defaults:
  - Show: Arrows, Curved lines (straight otherwise), Order by year (every paper within its own year, whatever pulls it), Size by citations, Orphans (papers without links), Names, Dots, Lines.
  - Forces: Link length, Longest link (a link never stretches far past it; at the end of the slider there is no limit), Link pull, Push apart, Hold together, Gather clusters.
  - Colour by: Clusters, Folders, None; the groups below are the legend, lit when pointed at and gone to when pressed.
- **Editing**, by a person or an agent:
  - Link to... joins two papers by hand, with a word on why if wanted ("same method"); a hand-made link is dashed. A found link can be given a word too.
  - Remove link: a hand-made one is gone; a found one is hidden and stays hidden when the library is scanned again.
  - Every edit is written at once, says what it did, with Undo; Ctrl+Z takes edits back in turn, together with those of the topic folders.
- **Agents**: `paperbank links list [<id>] | missing [<id>] | add <from> <to> [--label] | remove <from> <to> | restore <from> <to> | place <id> <x> <y> | free <id> | apply EDIT`, and the MCP tools `links_list`, `links_missing`, `links_add`, `links_apply`. `list` gives each link with how it was found and on which page, the clusters, and the papers with no link. `missing` gives the works to add; `paperbank request add` and `request open` then open their pages. `apply` takes many edits at once, all or none.
- An open Links view follows each change as it is made, by whoever made it.
- Everything but the picture itself is reachable by keyboard: Find a paper (`/`) selects it, and its panel holds its links and its actions.
- With reduced motion the graph is worked out unseen and shown at rest.

## Never

- A title in the text taken as a citation by itself: "Flexible metal-organic frameworks" is a paper and a phrase, and linked papers of 2013 to one of 2014.
- A model deciding whether two papers cite each other: links are found by code or stated by hand.
- Bright colours, black lines and names set over the dots: the first look, found ugly.
- Papers pulled off their year by their links: in the first try Grimme 2010 stood at 2015.
- Counts beside papers, clusters or lists (`web/PRODUCT.md`).

## Status

- Measured on a library of 740 papers (2026-12-25): the registry's lists give 1876 links, the text 270 more; 34 of those 270 were read, 32 were right and the other two were two copies of one work, now left out. 610 papers are linked. The text alone finds two thirds of what the lists hold, since many publishers print references without titles or DOIs.
- The first scan of that library takes 9 s, once; a new paper after that a moment. Drawing takes about 4 ms a frame while the map settles (Edge, 610 papers, 2158 links).
- Not looked at in WebKit (the macOS app): its trackpad gestures follow the reader's code. By touch, a pinch does not zoom.

## Where it lives

- `src/paperbank/linking.py` (core: finding, joining hand-made and found), `src/paperbank/clusters.py` (core: Louvain), `src/paperbank/citescan.py` (the scan into `index.db`: `reftext`, `textlinks`, `citedworks`), `src/paperbank/notes/links.py` (`links` and `places` in `notes.db`, `/api/links`), `src/paperbank/cli/links.py`, `src/paperbank/cli/mcp.py`.
- `web/src/topics/links/`; the options are kept under `linksOptions` and `linksPane`, the zoom's numbers under `tuning.links`, in `web/src/settings/registry.ts`.

## References

- How others do it: Citation Graph for Zotero (offline links from the PDFs' DOIs and titles, force layout, hiding by isolation), https://forums.zotero.org/discussion/134183; Litmaps (papers placed by hand, by year), https://docs.litmaps.com/en/articles/9181490-use-and-edit-litmaps-visualization; Obsidian's graph (the forces and display options), https://obsidian.md/help/plugins/graph; Connected Papers (similarity by shared references, not used here: it joins papers that do not cite each other), https://www.connectedpapers.com/about.
- Direct citations relate papers more accurately than shared ones: van Eck and Waltman, "CitNetExplorer", Journal of Informetrics 8, 802-823 (2014), https://arxiv.org/abs/1404.5322.
- Louvain: Blondel, Guillaume, Lambiotte and Lefebvre, "Fast unfolding of communities in large networks", J. Stat. Mech. P10008 (2008), https://arxiv.org/abs/0803.0476
- Springs and repulsion: d3-force (velocity Verlet, Barnes-Hut), https://d3js.org/d3-force

## Checks

- `pytest -q tests/test_links.py`; `node --test web/src/topics/links/*.test.mjs`; `cd web && pnpm build`.
