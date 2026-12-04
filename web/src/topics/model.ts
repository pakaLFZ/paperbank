import { flushSync } from "react-dom";
import type { Folder, Paper } from "../api";

export const PINNED = "pinned";

export function withPinned(folders: Folder[], papers: Map<string, Paper>): Folder[] {
  const pinned = [...papers.values()]
    .filter((paper) => paper.pinned)
    .sort((a, b) => (b.pinned ?? "").localeCompare(a.pinned ?? ""))
    .map((paper) => paper.id);
  return pinned.length ? [{ key: PINNED, label: "Pinned", papers: pinned, folders: [] }, ...folders] : folders;
}

/** The folders from the top down to the one with this key, or [] when no folder has it. */
export function trail(folders: Folder[], key: string): Folder[] {
  for (const folder of folders) {
    if (folder.key === key) return [folder];
    const inner = trail(folder.folders, key);
    if (inner.length) return [folder, ...inner];
  }
  return [];
}

export function paperKey(folder: string, paper: string): string {
  return `${folder}:${paper}`;
}

export function paperOf(value: string): string | null {
  const at = value.lastIndexOf(":");
  return at < 0 ? null : value.slice(at + 1);
}

/** The name a folder's label carries through a view transition, so it travels between the map, the outline and the tiles. */
export function travelName(key: string): string {
  return `topic-${key.replace(/[^a-z0-9-]/gi, "-")}`;
}

export function travel(update: () => void): void {
  const start = (document as Document & { startViewTransition?: (callback: () => void) => unknown }).startViewTransition;
  if (!start || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  start.call(document, () => flushSync(update));
}
