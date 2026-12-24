import { Check, FolderInput } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { api } from "../api";
import { IconButton, MENU_ROW } from "../ui/controls";

/** Files the paper in a topic folder: type a new path ("Batteries/Cathodes") or pick one there is. Once filed it can go back to the automatic sorting. The Topics page hears of it by the event the server writes. */
export function FileButton({ paper, onOpenChange }: { paper: string; onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [shelf, setShelf] = useState<{ folders: string[]; folder: string | null } | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);

  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
    if (!next) return;
    setTyped("");
    setError(null);
    api.foldersFor(paper).then(setShelf, (reason: Error) => setError(reason.message));
  };
  const file = (folder: string) => {
    api.file([paper], folder).then(
      () => toggle(false),
      (reason: Error) => setError(reason.message),
    );
  };

  const words = typed.trim().toLowerCase();
  const matching = (shelf?.folders ?? []).filter((folder) => folder.toLowerCase().includes(words));
  const current = shelf?.folder?.toLowerCase();

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <IconButton label="File in a folder">
          <FolderInput size={15} strokeWidth={1.6} />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex w-[min(300px,calc(100vw-32px))] flex-col gap-1 rounded-[var(--radius-menu)] p-1">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (words) file(typed);
            }}
          >
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-label="Folder"
              placeholder="New folder, or Folder/Subfolder"
              spellCheck={false}
              className="h-8 w-full rounded-[var(--radius-control)] bg-transparent px-2.5 text-[13px] text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-faint)]"
            />
          </form>
          {error ? <p className="px-2.5 py-1 text-[13px] text-[var(--color-danger)]">{error}</p> : null}
          {matching.length ? (
            <ul className="max-h-[240px] overflow-y-auto" aria-label="Folders">
              {matching.map((folder) => (
                <li key={folder}>
                  <button type="button" className={MENU_ROW} onClick={() => file(folder)}>
                    <span className="min-w-0 flex-1 truncate">{folder}</span>
                    {folder.toLowerCase() === current ? <Check size={14} strokeWidth={1.8} aria-label="Filed here" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {shelf?.folder ? (
            <button type="button" className={MENU_ROW} onClick={() => file("")}>
              Sort automatically
            </button>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
