type Returned = { at: string; words: string };

const boxes = new Map<string, string>();
/* Per note, the words that came back unsent and still stand first in its box, oldest first. */
const returned = new Map<string, Returned[]>();
const followers = new Set<() => void>();

function set(note: string, text: string): void {
  boxes.set(note, text);
  for (const each of followers) each();
}

function joined(parts: string[]): string {
  return parts.filter((part) => part.trim()).join("\n\n");
}

/** The words in each note's reply box. A box is emptied when its note closes, unless words that could not be sent came back to it: then it stands as it was when the note is opened again. */
export const replyBox = {
  text(note: string): string {
    return boxes.get(note) ?? "";
  },
  write(note: string, text: string): void {
    if (!text.trim()) returned.delete(note);
    set(note, text);
  },
  /** Words sent at `at` that did not arrive: put before the newer ones, after older ones that came back earlier. */
  giveBack(note: string, words: string, at: string): void {
    const now = replyBox.text(note);
    let before = returned.get(note) ?? [];
    let stands = joined(before.map((each) => each.words));
    if (!now.startsWith(stands)) {
      before = [];
      stands = "";
    }
    const all = [...before, { at, words }].sort((a, b) => a.at.localeCompare(b.at));
    returned.set(note, all);
    set(note, joined([...all.map((each) => each.words), stands ? now.slice(stands.length).replace(/^\n\n/, "") : now]));
  },
  close(note: string): void {
    if (!returned.has(note)) boxes.delete(note);
  },
  follow(follower: () => void): () => void {
    followers.add(follower);
    return () => {
      followers.delete(follower);
    };
  },
};
