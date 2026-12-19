/*
 * Where each paper was left, kept in this browser or app per paper (localStorage): the zoom (or "fit the width"), the page,
 * the spot of that page at the window's top-left corner in PDF points, and the pages' sideways shift. Reopening the paper,
 * or the app, shows it as it was left (spec/reader/rendering.md).
 */
import type { Viewer } from "./viewer";
import { shiftColumn } from "./zoom";
import { kept } from "../settings/registry";

export type Left = { fit: boolean; scale: number; page: number; x: number; y: number; shift: number };

const KEY = kept.view.key;

export function recall(paper: string): Left | null {
  try {
    const left = JSON.parse(localStorage.getItem(KEY + paper) ?? "null") as Left | null;
    return left && left.page > 0 && Number.isFinite(left.scale) ? left : null;
  } catch {
    return null;
  }
}

/** Keep how the paper is shown now. */
export function keep(paper: string, made: Viewer, fit: boolean): void {
  const { viewer } = made;
  const page = viewer.currentPageNumber;
  const pageView = viewer.getPageView(page - 1);
  if (!pageView?.div || !viewer.currentScale) return;
  const shown = pageView.div.getBoundingClientRect();
  const window_ = viewer.container.getBoundingClientRect();
  const [x, y] = pageView.viewport.convertToPdfPoint(window_.left - shown.left, window_.top - shown.top);
  const shift = parseFloat((viewer.viewer as HTMLElement).style.left) || 0;
  const left: Left = { fit, scale: viewer.currentScale, page, x, y, shift };
  try {
    localStorage.setItem(KEY + paper, JSON.stringify(left));
  } catch {
    /* the place then lasts for this visit only */
  }
}

/** Show the paper as it was left: its zoom first, then the same spot at the top-left corner, then the same shift. */
export function restore(made: Viewer, left: Left): void {
  const { viewer } = made;
  if (left.page > viewer.pagesCount) return;
  if (!left.fit) viewer.currentScale = left.scale;
  viewer.scrollPageIntoView({ pageNumber: left.page, destArray: [null, { name: "XYZ" }, left.x, left.y, null], allowNegativeOffset: true });
  if (left.shift) shiftColumn(viewer.viewer as HTMLElement, left.shift);
}
