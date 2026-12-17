# Agent attention: an agent sees what the reader selects, and invites them to look

## Demand

- "add a feature of I select then claude know where I am selecting and claude can scroll the page and highlight (temporary, like user select) to get user's attention. before this claude auto scroll claude would send an invitation which looks like a notification asking user if user wants" *(user, 2026-12-17; typing slips corrected)*. Reading: an agent can ask where the reader is and what words they selected; an agent never moves the reader's view on its own: it sends an invitation, shown as a notification, and only when the reader accepts does the reader scroll to the place and light the words up for a moment, the way a selection looks.

## Behaviour

- **What the reader sees, for an agent.** While a paper is open, the reader reports the paper, the page in view and the words selected (their page, text and one rectangle per line) a quarter of a second after they settle, in the background; closing the paper reports nothing open. `paperbank viewing` prints it: `{open, paper: {id, label, title}, page, selection: {page, quote, rects} | null, at, seconds_ago, read}`, where `read` is the `paperbank read` command for that page.
- **An invitation.** `paperbank invite <paper id> ['sentence'] [--page N] [--text 'why'] [--as NAME] [--wait [--timeout S]]` asks the reader to look at a sentence (found in the PDF as `notes highlight` finds one, with the same refusals) or, without a sentence, at a page (`--page` then needed). `--as` names who invites (default Claude; `user` is refused). `--wait` blocks until the reader answers and prints `followed`, `declined` or `timeout` (default 300 s). `paperbank invitations [--pending]` lists every invitation with its answer.
- **The notification.** Every page of the app shows the oldest waiting invitation as a glass card in the top right corner, below the top bar: who invites, the paper and page, the message, and the words (at most three lines), with Not now and Show me. More waiting invitations show as "1 of N" and come one at a time. It takes no focus, so typing elsewhere is not interrupted; Escape (outside a text field) is Not now.
- **Show me.** The card goes at once and the answer is sent in the background. The paper opens if it is not the one open; the view glides so the words sit in the middle of the screen (the top of the page, for a page invitation), and the words light up in the colour of a text selection for about four seconds, then fade. Nothing is written to the paper or the notes. With reduced motion the view jumps and the light does not fade in or out.
- The first answer stands: an invitation answered in one window disappears from the others.
- `paperbank notes watch` does not print invitations or answers.

## Never

- The reader's view moved by an agent without the reader's Show me.
- An invitation that takes the keyboard focus or covers the page's middle.
- The temporary light stored as a mark.

## Status

- Looked at in headless Chromium (see Checks); not yet looked at by the user.

## Where it lives

- `src/paperbank/notes/attention.py` (tables `viewing` and `invitations` in notes.db), `src/paperbank/notes/routes.py` (`/api/viewing`, `/api/invitations`), `src/paperbank/cli/attention.py` (`viewing`, `invite`, `invitations`), `src/paperbank/cli/notes.py` (`locate`, shared with `notes highlight`).
- `web/src/ui/Invitations.tsx` (the card), `web/src/reader/attention.ts` (the spot handed to the reader), `web/src/reader/ReaderPage.tsx` (the report, the glide, the light), `web/src/reader/PageLayer.tsx` and `web/src/styles.css` (`.pb-glow`).

## Checks

- `tests/test_attention.py`: the report and `paperbank viewing`; an invitation, its answer (the first answer stands), `--wait` timing out, and the refusals.
- `cd web && pnpm build`.
- Looked at in headless Chromium on 2026-12-17 against a one-paper library: words selected on page 1 were printed by `paperbank viewing`; an invitation to a sentence on page 5 showed as the card 0.8 s after `paperbank invite`; Show me glided the view from the top to page 5 with the three lit lines in the middle of the screen, and the light was gone 5 s later; Not now on the Library page left the page where it was; the server recorded followed and declined.
