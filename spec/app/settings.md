# Settings and the citation format

## Demand

- "add a setting button in paperbank which is shown in home and read mode next to the light mode button, which opens to a new page of setting, and which allows u to choose ur format of citation. list a variety of choices. then, make citation display faster." *(user, 2026-11-29)*
- "I dont know why in setting page, for citation style, its so slow. try use a built in example. take the attention is all u need paper as example so that there is no delay" *(user, 2026-11-29)*

- "setting should be right next to the minimize button" *(user, 2026-12-18)*
- "in the setting, add if turn on auto centering when zoomed out, and make it default on" *(user, 2026-12-18)*
- "put sync and device (cloud) setting to setting panel as well" *(user, 2026-12-18)*
- "also add a setting for app text size, and make the setting page more compact and clean. consider use collabsable reasonabley. read https://developer.apple.com/design/human-interface-guidelines/settings before u design" *(user, 2026-12-19)*

## Behaviour

- **Compact and few** (Apple's guidance for settings: few settings, good defaults, only general ones rarely changed, nothing the system already sets; a stable page that reopens as it was left). One column 640 px wide. A group is a small grey title over a bordered list of rows; a row is the setting's name, one short grey line of what it does under it, and its control at the right. In order: **General** (desktop app only): **Text size**, 90 %, 100 %, 110 %, 125 % or 150 % in a row of choices, the whole app drawn at that size, words and pages alike (the webview's zoom, `web/src/ui/appTextSize.ts`; every window follows at once); a browser has its own zoom (Ctrl + / -), so there it is not offered. **Reading**: the two switches. **Library**: **Filing workers**, 1, 2, 3, 5 or 8 (and the number in force when it is another), how many dropped papers are read and looked up at once while they are filed; each is then put into the library in turn, which keeps the index whole. It is kept in the library shown (notes.db, `ingest_jobs`; `PATCH /api/settings {"ingest_jobs": 4}`), and until it is chosen the config's `ingest_jobs` (5) is in force; dropped papers are filed by `paperbank ingest --file-jobs N`. Not shown when the server is older than it. *(user, 2026-12-19: "can u add a setting to enable multi worker filling")* Then what is set once and rarely looked at again, folded, each a bordered box whose header shows its current value while closed: **Citation format** (the current style's name), **Zotero** (import and export with their progress bars, and a prompt for an agent; `spec/app/zotero.md`), and in the desktop app **Devices** (the devices' names), with Sync inside it. A fold opens and closes at once, with no animation, and which are open is kept (`paperbank.settingsOpen`), so the page reopens as it was left.
- A gear button stands at the right end of the top bar of the Library, Topics, Notes and Settings pages, at the window's right edge: in the desktop app right beside the minimise button, in a browser 8 px from the edge. In the reader it is a row of the three-dot menu. It opens `/settings` (*superseded*: just left of the theme button).
- **Devices** (desktop app only, `web/src/settings/DeviceSettings.tsx`), device management first, for any number of devices: one row per device with its icon (a laptop for a folder on this computer, a cloud for an ssh host), its name ("Cloud (fornax)", "This device", or the name given it), how it stands (connected, connecting, not connected) and where it is (me@host, or the folder); the window's own device is marked "this window". A row opens to its settings, editable in place: Name, then for an ssh host Host, User, Key and Start command, for a folder Library folder and paperbank program; files and folders also have "Choose…", the system's own picker (`tauri-plugin-dialog`). Save writes connection.json and the app stops a removed device and reconnects a changed one the window shows; another ssh device is contacted only when it is picked; when the list or a name changed the window reloads so every menu shows it. Cancel puts the values back. Remove takes a device out (not the one the window shows, and never the last). **Add device** makes "An ssh host" or "A folder on this computer". *(user, 2026-12-19: "put sync into device, and device should first be device management assume user have more than 1 device"; asked, the user chose real support for any number of devices)*
- **Found in your ssh settings**, under the devices: the hosts of `~/.ssh/config` that are no device yet, read from the files each time Settings opens; one click adds a host and connects (`spec/app/desktop.md`). A device made this way shows its name and start command; the rest is ssh's.
- **Sync** sits inside Devices, under the list (`web/src/settings/SyncSettings.tsx`): a From and a To device, then "Copy across" or "Both ways". Each compares the two libraries' paper ids and copies the papers one side lacks, whole and with their notes (`spec/app/desktop.md`, bundles); papers both hold stay as they are. A grey fill shows how far it has gone; a toast says what was added.
- **Reading.** The first section holds two switches. "Keep pans straight", on by default: a pan of a zoomed page that runs nearly straight up, down or across stays on that line, and the more it leans the more of the lean is let through; off, a pan moves the page exactly as the hand does (`reader/rendering.md`; `localStorage["paperbank.straightPans"]`). "Centre pages when zoomed out", on by default. On: a page narrower than the view is centred after a zoom out (pdf.js's layout). Off: a zoom out leaves the page where the gesture put it, so the spot under the pointer does not move (`reader/rendering.md`). Kept in this browser or app (`localStorage["paperbank.centreZoomOut"]`), like the theme: it is how this screen reads, not library data.
- The Settings page has one section, "Citation format": one row per style, its name on the left and one built-in paper, Vaswani et al. 2017, "Attention is all you need" (NeurIPS 30), formatted in that style on the right. The examples are formatted once per server and reused, so the page fills with no wait. The chosen row is filled and ticked. A click chooses at once and is saved; a failed save puts the old choice back and says why in a toast.
- The styles, 19 of them: Harvard (Cite Them Right, the default), APA 7th edition, Chicago author-date, Chicago notes and bibliography, MLA 9th edition, IEEE, Vancouver, AMA 11th edition, Nature, Science, Cell, ACS, RSC, Angewandte Chemie, APS (Physical Review), AIP, Elsevier author-date, Elsevier numbered, Springer author-date.
- The Cite menu (reader and library rows, `paper-actions.md`) shows and copies the reference in the chosen style. A numbered style's label ("[1]", "1.") is left off, since a copied reference stands alone.
- The Cite menu opens filled: the reader asks for the paper's citation as the paper opens, and pointing at (or focusing) any Cite button asks for it before the click. Each paper's answer is kept for the page's life; choosing another style forgets them.
- The choice is kept in `notes.db` (`settings`, key `cite_style`), so it holds in every browser and on every port the app is opened through. `paperbank cite --as text --style <key>` takes the same keys.

## Never

- A style list that only names styles: each row shows its example, so the choice is made by looking.
- Fetching the citation only when the menu opens (the menu showed "Loading" first).
- Keeping the choice in the browser's storage: a forwarded port is a new origin and would lose it.

## Status

- Met in the code. The styles are the CSL project's files (zotero.org/styles, CC BY-SA 3.0) that citeproc-py formats without error; "Chicago notes and bibliography (full notes)" failed on two library records and was left out.

## Where it lives

- `src/paperbank/styles/*.csl`, `src/paperbank/citestyles.py` (keys, names, default, the example paper), `src/paperbank/citeformat.py` (`to_text`, the numbered label), `src/paperbank/notes/routes.py` (`GET`/`PATCH /api/settings`, `GET /api/cite/<id>?style=`), `src/paperbank/notes/db.py` (`setting`, `set_setting`).
- `web/src/settings/SettingsPage.tsx`, `web/src/ui/controls.tsx` (`SettingsButton`), `web/src/ui/citations.ts` (the kept citations and the early request), `web/src/ui/CiteButton.tsx`.

## Checks

- `pytest -q tests/test_settings_dropin.py` (every style formats a record with no numbered label; the choice is kept and used by `/api/cite`; an unknown style is refused).
- `cd web && pnpm build`.
