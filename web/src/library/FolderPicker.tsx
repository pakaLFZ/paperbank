import { Check } from "lucide-react";
import { useState } from "react";
import { MENU_ROW } from "../ui/controls";

/** Choose a folder by its path: type a new one ("Batteries/Cathodes") or pick one there is, narrowed by what is typed. `other` is one more choice that is no folder. */
export function FolderPicker({ folders, current, error, onPick, other }: {
  folders: string[];
  current: string | null;
  error?: string | null;
  onPick: (path: string) => void;
  other?: { label: string; run: () => void } | null;
}) {
  const [typed, setTyped] = useState("");
  const words = typed.trim().toLowerCase();
  const matching = folders.filter((folder) => folder.toLowerCase().includes(words));
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (words) onPick(typed.trim());
        }}
      >
        <input
          autoFocus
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
              <button type="button" className={MENU_ROW} onClick={() => onPick(folder)}>
                <span className="min-w-0 flex-1 truncate">{folder}</span>
                {folder.toLowerCase() === current?.toLowerCase() ? <Check size={14} strokeWidth={1.8} aria-label="Filed here" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {other ? (
        <button type="button" className={MENU_ROW} onClick={other.run}>
          {other.label}
        </button>
      ) : null}
    </>
  );
}
