import { FolderInput } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { api } from "../api";
import { IconButton } from "../ui/controls";
import { FolderPicker } from "./FolderPicker";

/** Files the paper in a topic folder. Once filed it can go back to the automatic sorting. The Topics page hears of it by the event the server writes. */
export function FileButton({ paper, onOpenChange }: { paper: string; onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [shelf, setShelf] = useState<{ folders: string[]; folder: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
    if (!next) return;
    setError(null);
    api.foldersFor(paper).then(setShelf, (reason: Error) => setError(reason.message));
  };
  const file = (folder: string) => {
    api.editFolders({ file: { [paper]: folder } }).then(
      () => toggle(false),
      (reason: Error) => setError(reason.message),
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <IconButton label="File in a folder">
          <FolderInput size={15} strokeWidth={1.6} />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex w-[min(300px,calc(100vw-32px))] flex-col gap-1 rounded-[var(--radius-menu)] p-1">
          <FolderPicker
            folders={shelf?.folders ?? []}
            current={shelf?.folder ?? null}
            error={error}
            onPick={file}
            other={shelf?.folder ? { label: "Sort automatically", run: () => file("") } : null}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
