import { FolderInput, FolderOutput, FolderPlus, Pencil, Pin, Trash2, type LucideIcon } from "lucide-react";
import { DropdownMenu, Popover } from "radix-ui";
import { useEffect, useState } from "react";
import { api, type Folder } from "../api";
import { FolderPicker } from "../library/FolderPicker";
import { MENU_ROW } from "../ui/controls";
import { isOwn } from "./folderEdits";
import type { At } from "./MapNodeView";
import type { FolderEdits } from "./useFolderEdits";

/** What the menu is about: a folder, a paper (with the folder it is shown in), or the empty map. */
export type Subject = { folder: Folder } | { paper: string; own: boolean } | { map: true };

/** The one menu of the map, opened at a point: a node's menu button, a right click or the Menu key. Move to... turns it into the folder picker, in the same place. */
export function MapMenu({ subject, at, edits, onClose, onRename, onCreate }: {
  subject: Subject;
  at: At;
  edits: FolderEdits;
  onClose: () => void;
  onRename: (folder: Folder) => void;
  onCreate: (inside: Folder | null) => void;
}) {
  const [moving, setMoving] = useState(false);
  const anchor = <span aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />;

  if (moving && !("map" in subject)) {
    return (
      <Popover.Root open onOpenChange={(open) => !open && onClose()}>
        <Popover.Anchor asChild>{anchor}</Popover.Anchor>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={0} collisionPadding={8} className="glass z-50 flex w-[min(300px,calc(100vw-32px))] flex-col gap-1 rounded-[var(--radius-menu)] p-1">
            <Destinations subject={subject} edits={edits} onClose={onClose} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  }

  const act = (run: () => void) => () => {
    onClose();
    run();
  };
  const items: { label: string; icon: LucideIcon; keys?: string; run: (event: Event) => void }[] = [];
  const move = { label: "Move to…", icon: FolderInput, run: (event: Event) => (event.preventDefault(), setMoving(true)) };
  if ("map" in subject) items.push({ label: "New folder", icon: FolderPlus, run: act(() => onCreate(null)) });
  else if ("folder" in subject) {
    const { folder } = subject;
    items.push({ label: "Rename", icon: Pencil, keys: "F2", run: act(() => onRename(folder)) });
    items.push({ label: "New folder inside", icon: FolderPlus, run: act(() => onCreate(folder)) });
    items.push(move);
    if (isOwn(folder)) items.push({ label: "Remove folder", icon: Trash2, run: act(() => void edits.remove(folder)) });
    else items.push({ label: "Keep as my folder", icon: Pin, run: act(() => edits.keep(folder)) });
  } else {
    items.push(move);
    if (subject.own) items.push({ label: "Sort automatically", icon: FolderOutput, run: act(() => edits.filePaper(subject.paper, "")) });
  }

  return (
    <DropdownMenu.Root open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenu.Trigger asChild>{anchor}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={0}
          collisionPadding={8}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="glass z-50 flex min-w-[190px] flex-col rounded-[var(--radius-menu)] p-1 outline-none"
        >
          {items.map(({ label, icon: Icon, keys, run }) => (
            <DropdownMenu.Item key={label} onSelect={run} className={`${MENU_ROW} cursor-default outline-none data-[highlighted]:bg-[var(--color-hover)]`}>
              <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
              <span className="flex-1">{label}</span>
              {keys ? <span className="text-[12px] text-[var(--color-ink-faint)]">{keys}</span> : null}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Destinations({ subject, edits, onClose }: { subject: { folder: Folder } | { paper: string }; edits: FolderEdits; onClose: () => void }) {
  const [shelf, setShelf] = useState<{ folders: string[]; folder: string | null }>({ folders: [], folder: null });
  const [error, setError] = useState<string | null>(null);
  const paper = "paper" in subject ? subject.paper : undefined;
  const folder = "folder" in subject ? subject.folder : undefined;
  useEffect(() => {
    api.foldersFor(paper).then(setShelf, (reason: Error) => setError(reason.message));
  }, [paper]);

  const own = folder?.path?.toLowerCase();
  const above = folder?.path?.split("/").slice(0, -1).join("/");
  const listed = own === undefined ? shelf.folders : shelf.folders.filter((each) => !`${each.toLowerCase()}/`.startsWith(`${own}/`));
  return (
    <FolderPicker
      folders={listed}
      current={folder ? above || null : shelf.folder}
      error={error}
      onPick={(path) => {
        onClose();
        if (folder) edits.moveFolderTo(folder, path);
        else if (paper) edits.filePaper(paper, path);
      }}
      other={folder && above ? { label: "Move to the top", run: () => (onClose(), edits.moveFolder(folder, null)) } : null}
    />
  );
}
