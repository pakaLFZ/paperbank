import { Pencil } from "lucide-react";
import { useState } from "react";
import type { Folder } from "../api";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { IconButton } from "../ui/controls";
import type { FolderEdits } from "./useFolderEdits";

/** Rename and remove, beside the path of a hand-made folder. The whole path is edited, so a rename can also move it; removing it leaves its papers in the folder above, or, from the top, to the automatic sorting. */
export function FolderTools({ folder, edits, onRemoved }: { folder: Folder; edits: FolderEdits; onRemoved: () => void }) {
  const path = folder.path ?? "";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(path);

  const rename = () => {
    setEditing(false);
    if (value.trim() && value.trim() !== path) void edits.renamePath(path, value);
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
      <ConfirmDelete label="Remove folder" onDelete={() => void edits.remove(folder).then(onRemoved)} />
    </span>
  );
}
