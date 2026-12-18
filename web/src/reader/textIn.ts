import type { Box } from "./geometry";

const MOST_CHARS = 20_000;

type Piece = { text: string; left: number; right: number; middle: number; height: number };

/**
 * The words of a page that lie inside a box (page fractions), read from the page's text layer in reading order: a
 * letter counts when its centre is inside, so a box cut through a line takes only the letters it covers. Lines are
 * joined as a selection's are (a word broken by a hyphen at a line's end is made whole). Kept as an area note's quote.
 */
export function textIn(div: HTMLElement, box: Box): string {
  const layer = div.querySelector<HTMLElement>(".textLayer");
  if (!layer) return "";
  const page = div.getBoundingClientRect();
  const area = {
    left: page.left + box[0] * page.width,
    top: page.top + box[1] * page.height,
    right: page.left + box[2] * page.width,
    bottom: page.top + box[3] * page.height,
  };
  const centred = (r: DOMRect) => {
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return cx >= area.left && cx <= area.right && cy >= area.top && cy <= area.bottom;
  };
  const pieces: Piece[] = [];
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const whole = node.textContent ?? "";
    const span = node.parentElement;
    if (!whole || !span) continue;
    const outer = span.getBoundingClientRect();
    if (outer.width < 0.5 || outer.right < area.left || outer.left > area.right || outer.bottom < area.top || outer.top > area.bottom) continue;
    const inside = outer.left >= area.left && outer.right <= area.right && outer.top >= area.top && outer.bottom <= area.bottom;
    let text = whole;
    let left = outer.left;
    let right = outer.right;
    if (!inside) {
      text = "";
      left = Infinity;
      right = -Infinity;
      for (let k = 0; k < whole.length; k++) {
        range.setStart(node, k);
        range.setEnd(node, k + 1);
        const letter = range.getBoundingClientRect();
        if (!centred(letter)) continue;
        text += whole[k];
        left = Math.min(left, letter.left);
        right = Math.max(right, letter.right);
      }
    }
    if (text) pieces.push({ text, left, right, middle: outer.top + outer.height / 2, height: outer.height });
  }
  return joined(pieces).slice(0, MOST_CHARS);
}

function joined(pieces: Piece[]): string {
  let text = "";
  let last: Piece | null = null;
  for (const piece of pieces) {
    if (last) {
      const sameLine = Math.abs(piece.middle - last.middle) < Math.min(piece.height, last.height) * 0.6;
      if (!sameLine) text += "\n";
      else if (piece.left - last.right > piece.height * 0.18 && !/\s$/.test(text) && !/^\s/.test(piece.text)) text += " ";
    }
    text += piece.text;
    last = piece;
  }
  return text
    .replace(/-\s*\n\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
