import type { Folder, FolderEdit } from "../api";

/*
 * What an edit on the Topics page writes. Only hand-made folders are stored; an automatic one is computed again whenever
 * the library changes. So an edit of an automatic folder first makes it the reader's own: its whole top folder is
 * written down as it stands (adoption), changed as asked.
 */

/** An adoption: the edit, and where each automatic folder went (its old key to its new path), so it stays open and on its side. */
export type Adoption = { edit: FolderEdit; carry: Map<string, string> };

/** A folder's name as one level of a path. */
export function level(name: string): string {
  return name.replace(/\//g, "-").replace(/\s+/g, " ").trim();
}

/** The folders from the top down to this one, or []. */
function down(folders: Folder[], key: string): Folder[] {
  for (const folder of folders) {
    if (folder.key === key) return [folder];
    const inner = down(folder.folders, key);
    if (inner.length) return [folder, ...inner];
  }
  return [];
}

export function isOwn(folder: Folder): boolean {
  return folder.path !== undefined;
}

/** The path a folder has, or would have once adopted. */
export function pathOf(folders: Folder[], key: string): string {
  const way = down(folders, key);
  return way.at(-1)?.path ?? way.map((folder) => level(folder.label)).join("/");
}

/** Write an automatic folder down under `path`, with all it holds. */
export function written(folder: Folder, path: string, renamed?: { key: string; label: string }): Adoption {
  const file: Record<string, string> = {};
  const carry = new Map<string, string>();
  const walk = (each: Folder, at: string) => {
    carry.set(each.key, at);
    for (const paper of each.papers) file[paper] = at;
    for (const inner of each.folders) walk(inner, `${at}/${inner.key === renamed?.key ? renamed.label : level(inner.label)}`);
  };
  walk(folder, path);
  return { edit: { file }, carry };
}

/** Adopt the whole top folder this automatic folder lies in; `label` renames the folder on the way. */
export function adopt(folders: Folder[], key: string, label?: string): Adoption {
  const top = down(folders, key)[0];
  const renamed = label === undefined ? undefined : { key, label };
  return written(top, top.key === key && label !== undefined ? label : level(top.label), renamed);
}

/** What it takes for a folder to be the reader's own before something is put in it. */
export function claimed(folders: Folder[], key: string): Adoption {
  const folder = down(folders, key).at(-1);
  return folder && !isOwn(folder) ? adopt(folders, key) : { edit: {}, carry: new Map() };
}

/** The folder a paper is in, or null. */
export function holder(folders: Folder[], paper: string): Folder | null {
  for (const folder of folders) {
    if (folder.papers.includes(paper)) return folder;
    const inner = holder(folder.folders, paper);
    if (inner) return inner;
  }
  return null;
}

export function byPath(folders: Folder[], path: string): Folder | null {
  for (const folder of folders) {
    if (folder.path?.toLowerCase() === path.toLowerCase()) return folder;
    const inner = byPath(folder.folders, path);
    if (inner) return inner;
  }
  return null;
}

/** "New folder", or "New folder 2" and on when a folder beside it has that name. */
export function freeName(beside: Folder[]): string {
  const taken = new Set(beside.map((folder) => folder.label.toLowerCase()));
  let name = "New folder";
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `New folder ${i}`;
  return name;
}
