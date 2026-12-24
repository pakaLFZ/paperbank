import { useCallback, useEffect, useMemo, useRef } from "react";
import { api, type Folder, type FolderEdit } from "../api";
import { dismiss, toast } from "../ui/toast";
import { adopt, byPath, claimed, freeName, isOwn, level, pathOf, written, type Adoption } from "./folderEdits";

/** Loads the folders again; `carry` says where automatic folders went, so they stay open. */
export type Reload = (carry?: Map<string, string>) => Promise<Folder[]>;

export type FolderEdits = {
  rename: (folder: Folder, label: string) => void;
  /** Rename or move a hand-made folder by its whole path. */
  renamePath: (path: string, to: string) => Promise<void>;
  /** Put a folder in another; null: at the top. */
  moveFolder: (folder: Folder, into: Folder | null) => void;
  /** Put a folder under a path that is typed or picked. */
  moveFolderTo: (folder: Folder, into: string) => void;
  movePaper: (paper: string, into: Folder) => void;
  /** File a paper under a path; "" gives it back to the automatic sorting. */
  filePaper: (paper: string, path: string) => void;
  /** Make an automatic folder the reader's own as it stands. */
  keep: (folder: Folder) => void;
  remove: (folder: Folder) => Promise<void>;
  /** Make a folder inside another (null: at the top): the folder, and the key the one above it has now. Null when that failed. */
  create: (inside: Folder | null) => Promise<{ folder: Folder; above: string } | null>;
};

type Step = () => Promise<{ undo: FolderEdit }>;

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("input, textarea, [contenteditable=true]"));
}

function joined(above: string, name: string): string {
  return above ? `${above}/${name}` : name;
}

/** The edits of the Topics page. Each is written at once, says what it did, and can be taken back from its message or by Ctrl+Z; only the last edit's message stands, so edits are always taken back in turn. */
export function useFolderEdits(folders: Folder[], reload: Reload): FolderEdits {
  const undos = useRef<(() => void)[]>([]);
  const message = useRef<number | null>(null);

  const run = useCallback(async (steps: Step[], said: string, carry?: Map<string, string>): Promise<Folder[] | null> => {
    const back: FolderEdit[] = [];
    const takeBack = async () => {
      for (const edit of back) await api.editFolders(edit);
      await reload();
    };
    try {
      for (const step of steps) back.unshift((await step()).undo);
    } catch (reason) {
      toast((reason as Error).message, "danger");
      if (back.length) await takeBack().catch(() => undefined);
      return null;
    }
    const found = await reload(carry);
    const undo = () => {
      if (undos.current.at(-1) !== undo) return;
      undos.current.pop();
      if (message.current !== null) dismiss(message.current);
      takeBack().catch((reason: Error) => toast(reason.message, "danger"));
    };
    undos.current.push(undo);
    if (message.current !== null) dismiss(message.current);
    message.current = toast(said, "plain", { label: "Undo", run: undo });
    return found;
  }, [reload]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || typing(event.target)) return;
      const last = undos.current.at(-1);
      if (!last) return;
      event.preventDefault();
      last();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return useMemo(() => {
    const writing = (adoption: Adoption): Step => () => api.editFolders(adoption.edit);
    const place = (folder: Folder, above: string, claim: Adoption, said: string) => {
      const to = joined(above, level(folder.label));
      const claiming = Object.keys(claim.edit).length ? [writing(claim)] : [];
      if (isOwn(folder)) return void run([...claiming, () => api.renameFolder(folder.path!, to)], said, claim.carry);
      const moved = written(folder, to);
      void run([...claiming, writing(moved)], said, new Map([...claim.carry, ...moved.carry]));
    };
    return {
      rename: (folder, label) => {
        const name = level(label);
        if (!name || name === folder.label) return;
        if (!isOwn(folder)) {
          const { edit, carry } = adopt(folders, folder.key, name);
          return void run([() => api.editFolders(edit)], `Renamed to ${name}. The folder is now yours.`, carry);
        }
        const above = folder.path!.split("/").slice(0, -1).join("/");
        const to = joined(above, name);
        const other = byPath(folders, to);
        void run([() => api.renameFolder(folder.path!, to)], other && other.key !== folder.key ? `Joined with ${other.label}` : `Renamed to ${name}`);
      },
      renamePath: async (path, to) => void (await run([() => api.renameFolder(path, to)], `Moved to ${to.trim()}`)),
      moveFolder: (folder, into) =>
        place(folder, into ? pathOf(folders, into.key) : "", into ? claimed(folders, into.key) : { edit: {}, carry: new Map() }, into ? `Moved to ${into.label}` : "Moved to the top"),
      moveFolderTo: (folder, into) => place(folder, into, { edit: {}, carry: new Map() }, `Moved to ${into}`),
      movePaper: (paper, into) => {
        const claim = claimed(folders, into.key);
        void run([() => api.editFolders({ file: { ...claim.edit.file, [paper]: pathOf(folders, into.key) } })], `Moved to ${into.label}`, claim.carry);
      },
      filePaper: (paper, path) => void run([() => api.editFolders({ file: { [paper]: path } })], path ? `Moved to ${path}` : "Sorted automatically again"),
      keep: (folder) => {
        const { edit, carry } = adopt(folders, folder.key);
        void run([() => api.editFolders(edit)], `${folder.label} is now your folder`, carry);
      },
      remove: async (folder) => {
        const above = folder.path!.split("/").at(-2);
        await run([() => api.removeFolder(folder.path!)], above ? `Removed ${folder.label}. Its papers are now in ${above}.` : `Removed ${folder.label}. Its papers are sorted automatically again.`);
      },
      create: async (inside) => {
        const claim = inside ? claimed(folders, inside.key) : { edit: {}, carry: new Map<string, string>() };
        const within = inside ? pathOf(folders, inside.key) : "";
        const path = joined(within, freeName(inside ? inside.folders : folders));
        /* Folders stand in the order they are made: those it lies among first, the new one last. */
        const make = Object.fromEntries([...claim.carry.values(), path].map((each) => [each, null]));
        const found = await run([() => api.editFolders({ ...claim.edit, make })], "Made a folder", claim.carry);
        const folder = found && byPath(found, path);
        return folder && { folder, above: (within && byPath(found, within)?.key) || "" };
      },
    };
  }, [folders, run]);
}
