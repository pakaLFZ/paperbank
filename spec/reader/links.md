# Reader: links in the paper

## Demand

- "for images or links, I cannot annotate because my click triggers redirect. block links and make them triggerable through right click options, include an option of copy link" *(user, 2026-12-11)*
- "also can u make it smart so that if its fig 1a then it literally show fig 1a" *(user, 2026-12-19)*
- "on fig 2 hover, beneath it ass a little footer that basically give them an option to scrow to that page"; for a link to an appendix: "the screenshot has no footer or header that gives a button to scroll there. add it" *(user, 2026-12-19)*

## Behaviour

- **A link takes no click.** A left click, a drag or any drawing tool on a link (a citation, a figure reference, a URL, a picture wrapped in a link) acts on the page under it: words are selected, highlighted and underlined, areas framed, strokes drawn, marks picked, exactly as anywhere else. Nothing is opened.
- **Right click on a link** opens a small menu at the pointer with two entries:
  - **Open link**: an internal link jumps to its place in the paper (the Back chip returns, as before); an outside link opens in a new tab.
  - **Copy link**: an outside link copies its address; an internal link copies the reader's address of the page it points to (`/read/<paper>?page=N`, absolute).
- The menu closes on a choice, Esc, a press elsewhere, or a scroll. A right click away from links keeps the browser's own menu.
- Pointing at a link still tints it and, for an internal link, still shows the peek of where it leads; a citation whose reference is read shows its card instead (`citations.md`).
- **A figure is shown itself.** Pointing at a link to a figure ("Fig. 1", "Figure 2(b)": a link LaTeX names `figure.`, or a link whose words say Fig or Figure), or with the plain cursor at an unlinked mention of one, shows the figure cut out of its page, not a strip from the link's destination down: the caption "Figure N" / "Fig. N" / "Scheme N" is found in the page's words (the page the link leads to first, then the pages after it, then those before), and the figure is the drawings and images above it in its column, up to the paragraph line before them, with the words among them (axis labels), at most 460 x 420 px. A panel letter ("1a", "2(b)") narrows it to that panel when the letters are words on the page: a letter standing alone at a panel's corner (the panel runs to the next letter right of it on its row and the next row's letters below), or a sub-caption under it ("(a) Entropy estimation": the panel above it, between its neighbours' middles). Otherwise the whole figure. A figure that cannot be found keeps the strip. (`web/src/reader/figures.ts`, done in the reader from pdf.js's operator list and words; the same idea as `paperbank figure` on the server, `src/paperbank/figure.py`.)
- **A figure's caption and the figure full screen.** Under a figure's picture stands its caption (its first line and the lines under it that start where it starts, up to a wider gap, a line of another size or 14 lines), scrolling past 7 lines. A click on the picture shows the figure over the whole window on a dark ground, drawn three times as sharp as the window needs, with its caption under it: the wheel or a pinch zooms about the pointer (up to 8 times), a drag moves it, a double click puts it back, and Esc, the close button or a click beside the figure closes it. Nothing animates. *(user, 2026-12-19: "if its a figure, show figure caption as well if possible, and when click figure, full screen figure with zoom support")* (`web/src/reader/FigureViewer.tsx`)
- **The Back chip goes once the reader moves on.** After a jump (Go to page, Open link) the Back chip stays while the paper lands; the first scroll after it has stood still (700 ms after the jump, or 300 ms after the landing scroll's last step) fades it out over 400 ms. *(user, 2026-12-19: "when scrolled (moved) back button should fade away")*
- **Every picture has a foot to go there.** Under a figure, or under the strip of the page a link leads to (a section, an appendix, an equation), a thin foot reads "Figure 2 · page 5" or "Page 12" and holds **Go to page N** (words only, no arrow), which scrolls the paper smoothly to where the picture starts and leaves the Back chip (*user, 2026-12-19: "go to section button, remove arrow, add scroll animation"*). The picture then takes the pointer (it stays while the pointer moves onto it, 160 ms to travel), as the citation card does. No animation: it appears and goes at once.

## Never

- A left click on a link that opens it or jumps.
- A modifier key (Ctrl-click) as the only way to follow a link.

## Status

- Met in the code; not yet looked at in a browser by the user.
- Figures and the foot (2026-12-19): checked in headless Chromium on Deep Sets (arXiv 1703.06114): "Fig. 1" shows Figure 1 from page 4 with its foot, and Go to page 4 scrolled there with the Back chip shown. Outside the browser, with the same code: Figures 1 to 4 found (Figure 2 stands beside the text, its images reaching under the caption's top), "1b", "1c", "1d" cut to their columns by sub-captions. Not yet tried on a paper whose panel letters stand at the panels' corners.

## Where it lives

- `web/src/styles.css` (link annotations take no pointer events; `.pb-link-on`), `web/src/reader/links.ts` (`linkAt`), `web/src/reader/LinkMenu.tsx`, `web/src/reader/usePeek.tsx` (hover by position; the strip, its foot and `goTo`), `web/src/reader/figures.ts` (the caption, the figure's box, the panel, the picture), `web/src/reader/citations.ts` (`linkFigure`, `figureAt`).

## Checks

- `cd web && pnpm build`. No browser test yet.
