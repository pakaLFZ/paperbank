import { useMemo } from "react";
import { api, type LinksEdit, type PaperLink } from "../../api";
import { toast } from "../../ui/toast";
import type { Undoable } from "../useUndo";

export type LinkEdits = {
  /** Join two papers by hand. */
  join: (from: string, to: string) => void;
  /** Put a word on a link, or take it off (""). */
  label: (link: PaperLink, words: string) => void;
  /** A hand-made link is gone; a found one is hidden. */
  cut: (link: PaperLink) => void;
  restore: (links: PaperLink[]) => void;
  place: (paper: string, at: [number, number]) => void;
  /** Give papers back to the springs. */
  free: (papers: string[]) => void;
};

/** The edits of the Links map: each is written at once, says what it did, and can be taken back. */
export function useLinkEdits(name: (paper: string) => string, reload: () => Promise<unknown>, undoable: Undoable): LinkEdits {
  return useMemo(() => {
    const run = async (edit: LinksEdit, said: string) => {
      try {
        const { undo } = await api.editLinks(edit);
        await reload();
        undoable(said, async () => {
          await api.editLinks(undo);
          await reload();
        });
      } catch (reason) {
        toast((reason as Error).message, "danger");
        await reload();
      }
    };
    const pair = ({ from, to }: PaperLink) => ({ from, to });
    return {
      join: (from, to) => void run({ link: [{ from, to }] }, `Linked ${name(from)} to ${name(to)}`),
      label: (link, words) => {
        const label = words.trim();
        if (label === link.label) return;
        void run(label || link.by === "hand" ? { link: [{ ...pair(link), label }] } : { clear: [pair(link)] }, label ? `Labelled ${label}` : "Took the label off");
      },
      cut: (link) => void run({ cut: [pair(link)] }, link.by === "hand" ? "Removed the link" : `Hid the link from ${name(link.from)} to ${name(link.to)}`),
      restore: (links) => void run({ clear: links.map(pair) }, "The hidden links are back"),
      place: (paper, at) => void run({ place: { [paper]: at } }, `${name(paper)} stays here`),
      free: (papers) => void run({ place: Object.fromEntries(papers.map((paper) => [paper, null])) }, papers.length === 1 ? `${name(papers[0])} moves again` : "Every paper moves again"),
    };
  }, [name, reload, undoable]);
}
