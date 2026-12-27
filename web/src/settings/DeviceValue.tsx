import { Check, Copy, FolderOpen } from "lucide-react";
import { useState } from "react";
import { choosePath } from "../ui/banks";
import { IconButton } from "../ui/controls";
import { toast } from "../ui/toast";

/* One setting of a device, as Settings, Devices and the setup guide show it (src-tauri/src/connection.rs). */

type Pick = "file" | "folder";
export type Field = { key: string; label: string; hint?: string; pick?: Pick; placeholder?: string };

export const NAME: Field = { key: "name", label: "Name", hint: "empty: named after its host or folder", placeholder: "Lab server" };
export const SSH_FIELDS: Field[] = [
  { key: "host", label: "Host", hint: "the ssh host holding the library", placeholder: "cluster.example.org" },
  { key: "user", label: "User" },
  { key: "key", label: "Key", hint: "private key file; empty: ssh's own keys and the agent", pick: "file", placeholder: "~/.ssh/id_ed25519" },
  { key: "serve", label: "Start command", hint: "run on the host to start its reader" },
];
export const LOCAL_FIELDS: Field[] = [
  { key: "root", label: "Library folder", pick: "folder" },
  { key: "paperbank", label: "paperbank program", hint: "paperbank: the app's own, set up on first launch; or the full path of another", pick: "file" },
];
export const SSH_PROGRAM: Field = { key: "ssh", label: "ssh program", hint: "empty: ssh from PATH", pick: "file", placeholder: "ssh" };
export const field = (fields: Field[], key: string) => fields.find((each) => each.key === key) as Field;

const INPUT = "h-9 min-w-0 flex-1 rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3 text-[14px] text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none focus:shadow-[var(--glass-lift)]";
const BUTTON = "h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]";

/** One value: read with a Copy button, or, while editing, typed, with Choose… for a file or folder from the system's picker. */
export function Value({ field, value, editing, onChange }: { field: Field; value: string; editing: boolean; onChange: (value: string) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };
  const choose = () => {
    if (!field.pick) return;
    choosePath(field.pick === "folder", value).then((chosen) => chosen && onChange(chosen), (reason) => toast(String(reason), "danger"));
  };
  return (
    <div className="grid gap-1 px-3 py-2 sm:grid-cols-[200px_1fr] sm:items-center sm:gap-4">
      <span className="flex flex-col">
        <span className="text-[14px] text-[var(--color-ink)]">{field.label}</span>
        {field.hint ? <span className="text-[12px] text-[var(--color-ink-faint)]">{field.hint}</span> : null}
      </span>
      {editing ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <input aria-label={field.label} className={INPUT} value={value} placeholder={field.placeholder} onChange={(event) => onChange(event.target.value)} spellCheck={false} />
          {field.pick ? (
            <button type="button" onClick={choose} className={`${BUTTON} inline-flex shrink-0 items-center gap-1.5`}>
              <FolderOpen size={15} strokeWidth={1.6} />
              Choose…
            </button>
          ) : null}
        </span>
      ) : (
        <span className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 flex-1 select-text truncate font-[family-name:var(--font-mono)] text-[13px] text-[var(--color-ink-muted)]">
            {value || <span className="text-[var(--color-ink-faint)]">not set</span>}
          </span>
          {value ? (
            <IconButton label={copied ? "Copied" : "Copy"} onClick={copy}>
              {copied ? <Check size={15} strokeWidth={1.7} /> : <Copy size={15} strokeWidth={1.6} />}
            </IconButton>
          ) : null}
        </span>
      )}
    </div>
  );
}

