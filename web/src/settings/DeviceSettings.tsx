import { useEffect, useState, type ReactNode } from "react";
import { connectionGet, connectionSet, type Connection } from "../ui/banks";
import { toast } from "../ui/toast";

const FIELD = "h-9 w-full min-w-0 rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3 text-[14px] text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none focus:shadow-[var(--glass-lift)]";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 px-3 py-2 sm:grid-cols-[200px_1fr] sm:items-center sm:gap-4">
      <span className="flex flex-col">
        <span className="text-[14px] text-[var(--color-ink)]">{label}</span>
        {hint ? <span className="text-[12px] text-[var(--color-ink-faint)]">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

/**
 * The desktop app's two libraries, as connection.json holds them: the Cloud's ssh host, login, key and the command that
 * starts its reader, and this device's library folder and paperbank program. Save writes the file and reconnects each
 * library whose settings changed (src-tauri/src/lib.rs, connection_set).
 */
export function DeviceSettings() {
  const [form, setForm] = useState<Connection | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    connectionGet().then(setForm, (reason) => toast(String(reason), "danger"));
  }, []);
  if (!form) return null;

  const cloud = (key: keyof Connection["cloud"], value: string) => setForm({ ...form, cloud: { ...form.cloud, [key]: value } });
  const local = (key: keyof Connection["local"], value: string) => setForm({ ...form, local: { ...form.local, [key]: value } });
  const save = () => {
    setSaving(true);
    connectionSet(form).then(
      () => toast("Saved; reconnecting what changed"),
      (reason) => toast(String(reason), "danger"),
    ).finally(() => setSaving(false));
  };

  return (
    <section className="mt-8">
      <h2 className="mb-2 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Devices</h2>
      <p className="px-3 pb-1 text-[13px] font-medium text-[var(--color-ink-muted)]">Cloud</p>
      <Row label="Host" hint="the ssh host holding the library">
        <input className={FIELD} value={form.cloud.host} onChange={(e) => cloud("host", e.target.value)} placeholder="cluster.example.org" spellCheck={false} />
      </Row>
      <Row label="User">
        <input className={FIELD} value={form.cloud.user} onChange={(e) => cloud("user", e.target.value)} spellCheck={false} />
      </Row>
      <Row label="Key" hint="private key file; ~ is your home">
        <input className={FIELD} value={form.cloud.key} onChange={(e) => cloud("key", e.target.value)} placeholder="~/.ssh/id_ed25519" spellCheck={false} />
      </Row>
      <Row label="Start command" hint="run on the host to start its reader">
        <input className={FIELD} value={form.cloud.serve} onChange={(e) => cloud("serve", e.target.value)} spellCheck={false} />
      </Row>
      <p className="px-3 pb-1 pt-4 text-[13px] font-medium text-[var(--color-ink-muted)]">This device</p>
      <Row label="Library folder">
        <input className={FIELD} value={form.local.root} onChange={(e) => local("root", e.target.value)} spellCheck={false} />
      </Row>
      <Row label="paperbank program" hint={'pip install "paperbank[pymupdf,cite]"'}>
        <input className={FIELD} value={form.local.paperbank} onChange={(e) => local("paperbank", e.target.value)} spellCheck={false} />
      </Row>
      <div className="flex justify-end px-3 pt-2">
        <button type="button" disabled={saving} onClick={save} className="h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50">
          Save
        </button>
      </div>
    </section>
  );
}
