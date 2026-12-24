import { Pencil } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { IconButton } from "../ui/controls";
import { toast } from "../ui/toast";

/** Rename and remove, beside the path of a hand-made folder. The whole path is edited, so a rename can also move it; removing it gives its papers back to the automatic sorting. */
export function FolderTools({ path, above, onOpen, onReload }: {
  path: string;
  /** The folder it lies in, shown once this one is gone. */
  above: string | null;
  onOpen: (key: string | null) => void;
  onReload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(path);
  const failed = (reason: Error) => {
    toast(reason.message, "danger");
  };

  const rename = () => {
    if (!value.trim() || value.trim() === path) return setEditing(false);
    api.renameFolder(path, value).then(async (saved) => {
      await onReload();
      setEditing(false);
      onOpen(saved.key);
    }, failed);
  };
  const remove = () => {
    api.removeFolder(path).then(async () => {
      await onReload();
      onOpen(above);
    }, failed);
  };

  if (editing) {
    return (
      <form
        className="ml-2 min-w-[180px] flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          rename();
        }}
      >
        <input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setEditing(false);
          }}
          aria-label="Folder path"
          spellCheck={false}
          className="h-8 w-full rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2.5 text-[14px] text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none"
        />
      </form>
    );
  }
  return (
    <span className="ml-1 inline-flex items-center gap-0.5">
      <IconButton
        label="Rename or move folder"
        onClick={() => {
          setValue(path);
          setEditing(true);
        }}
      >
        <Pencil size={15} strokeWidth={1.6} />
      </IconButton>
      <ConfirmDelete label="Remove folder" onDelete={remove} />
    </span>
  );
}
