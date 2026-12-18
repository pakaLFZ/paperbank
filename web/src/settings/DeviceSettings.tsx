import { Check, Copy, FolderOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { choosePath, connectionGet, connectionSet, type Connection } from "../ui/banks";
import { IconButton } from "../ui/controls";
import { toast } from "../ui/toast";

type Pick = "file" | "folder";
export type Field = { part: "cloud" | "local"; key: string; label: string; hint?: string; pick?: Pick; placeholder?: string };

export const CLOUD: Field[] = [
  { part: "cloud", key: "host", label: "Host", hint: "the ssh host holding the library", placeholder: "cluster.example.org" },
  { part: "cloud", key: "user", label: "User" },
  { part: "cloud", key: "key", label: "Key", hint: "private key file; ~ is your home", pick: "file", placeholder: "~/.ssh/id_ed25519" },
  { part: "cloud", key: "serve", label: "Start command", hint: "run on the host to start its reader" },
];
export const LOCAL: Field[] = [
  { part: "local", key: "root", label: "Library folder", pick: "folder" },
  { part: "local", key: "paperbank", label: "paperbank program", hint: 'pip install "paperbank[pymupdf,cite]"', pick: "file" },
];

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

/**
 * The desktop app's two libraries, as connection.json holds them: the Cloud's ssh host, login, key and the command that
 * starts its reader, and this device's library folder and paperbank program. Read with a Copy button on each value;
 * Edit makes them editable (typed, or chosen with the system's picker for files and folders); Save writes the file and
 * reconnects each library whose settings changed (src-tauri/src/lib.rs, connection_set); Cancel puts them back.
 */
export function DeviceSettings() {
  const [saved, setSaved] = useState<Connection | null>(null);
  const [form, setForm] = useState<Connection | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    connectionGet().then((found) => {
      setSaved(found);
      setForm(found);
    }, (reason) => toast(String(reason), "danger"));
  }, []);
  if (!form || !saved) return null;

  const read = (field: Field) => String((form[field.part] as Record<string, unknown>)[field.key] ?? "");
  const write = (field: Field, value: string) => setForm({ ...form, [field.part]: { ...form[field.part], [field.key]: value } });
  const save = () => {
    setSaving(true);
    connectionSet(form).then(
      () => {
        setSaved(form);
        setEditing(false);
        toast("Saved; reconnecting what changed");
      },
      (reason) => toast(String(reason), "danger"),
    ).finally(() => setSaving(false));
  };
  const cancel = () => {
    setForm(saved);
    setEditing(false);
  };
  const rows = (fields: Field[]) => fields.map((field) => <Value key={field.key} field={field} value={read(field)} editing={editing} onChange={(value) => write(field, value)} />);

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between px-3">
        <h2 className="text-[12px] font-medium text-[var(--color-ink-faint)]">Devices</h2>
        {editing ? (
          <span className="flex gap-1">
            <button type="button" onClick={cancel} className={BUTTON}>Cancel</button>
            <button type="button" disabled={saving} onClick={save} className="h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50">
              Save
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className={BUTTON}>Edit</button>
        )}
      </div>
      <p className="px-3 pb-1 text-[13px] font-medium text-[var(--color-ink-muted)]">Cloud</p>
      {rows(CLOUD)}
      <p className="px-3 pb-1 pt-4 text-[13px] font-medium text-[var(--color-ink-muted)]">This device</p>
      {rows(LOCAL)}
    </section>
  );
}
