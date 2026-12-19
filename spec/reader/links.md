# Reader: links in the paper

## Demand

- "for images or links, I cannot annotate because my click triggers redirect. block links and make them triggerable through right click options, include an option of copy link" *(user, 2026-12-11)*

## Behaviour

- **A link takes no click.** A left click, a drag or any drawing tool on a link (a citation, a figure reference, a URL, a picture wrapped in a link) acts on the page under it: words are selected, highlighted and underlined, areas framed, strokes drawn, marks picked, exactly as anywhere else. Nothing is opened.
- **Right click on a link** opens a small menu at the pointer with two entries:
  - **Open link**: an internal link jumps to its place in the paper (the Back chip returns, as before); an outside link opens in a new tab.
  - **Copy link**: an outside link copies its address; an internal link copies the reader's address of the page it points to (`/read/<paper>?page=N`, absolute).
- The menu closes on a choice, Esc, a press elsewhere, or a scroll. A right click away from links keeps the browser's own menu.
- Pointing at a link still tints it and, for an internal link, still shows the peek of where it leads; a citation whose reference is read shows its card instead (`citations.md`).

## Never

- A left click on a link that opens it or jumps.
- A modifier key (Ctrl-click) as the only way to follow a link.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/styles.css` (link annotations take no pointer events; `.pb-link-on`), `web/src/reader/links.ts` (`linkAt`), `web/src/reader/LinkMenu.tsx`, `web/src/reader/usePeek.tsx` (hover by position).

## Checks

- `cd web && pnpm build`. No browser test yet.
