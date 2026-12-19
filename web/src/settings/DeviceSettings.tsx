import clsx from "clsx";
import { ChevronDown, ChevronRight, Cloud, Laptop, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { BANK, bankStates, connectionGet, connectionSet, placeOf, settingsName, type BankState, type Connection, type Device } from "../ui/banks";
import { toast } from "../ui/toast";
import { LOCAL_FIELDS, NAME, SSH_FIELDS, Value } from "./DeviceValue";
import { SyncSettings } from "./SyncSettings";

const BUTTON = "h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] disabled:opacity-50";
const PRIMARY = "h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50";
const DOT = { ready: "bg-[#3f8a7e]", connecting: "bg-[var(--color-ink-faint)]", updating: "bg-[var(--color-ink-faint)]", installing: "bg-[var(--color-ink-faint)]", failed: "bg-[var(--color-danger)]" } as const;
const WORDS = { ready: "connected", connecting: "connecting", updating: "updating paperbank", installing: "setting up paperbank", failed: "not connected" } as const;

function newDevice(kind: Device["kind"]): Device {
  const id = `${kind}-${Math.random().toString(36).slice(2, 8)}`;
  return kind === "ssh"
    ? { id, name: "", kind, host: "", user: "", key: "~/.ssh/id_ed25519", serve: "paperbank serve --ensure", ssh: null }
    : { id, name: "", kind, root: "~/Documents/paperbank", paperbank: "paperbank" };
}

/**
 * Device management (spec/app/desktop.md): every device the app reads a library on, one row each with its name, where
 * it is and how it stands; a row opens to its settings, editable in place (typed, or chosen with the system's picker),
 * with Save, Cancel and Remove. Add device makes an ssh host or a folder on this computer. Saving writes connection.json;
 * the app starts a new device, stops a removed one and reconnects a changed one, and the window reloads when the list
 * or a name changed, so every menu shows it. Sync, between any two devices, stands below.
 */
export function DeviceSettings() {
  const [saved, setSaved] = useState<Connection | null>(null);
  const [form, setForm] = useState<Connection | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [states, setStates] = useState<BankState[]>([]);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    connectionGet().then((found) => {
      setSaved(found);
      setForm(found);
    }, (reason) => toast(String(reason), "danger"));
    const read = () => void bankStates().then(setStates, () => undefined);
    read();
    const timer = window.setInterval(read, 3000);
    return () => window.clearInterval(timer);
  }, []);
  if (!form || !saved) return null;

  const change = (id: string, key: string, value: string) =>
    setForm({ devices: form.devices.map((device) => (device.id === id ? ({ ...device, [key]: value } as Device) : device)) });
  const save = (next: Connection) => {
    setSaving(true);
    const relist = next.devices.map((each) => `${each.id}:${each.name}`).join() !== saved.devices.map((each) => `${each.id}:${each.name}`).join();
    connectionSet(next).then(
      () => {
        setSaved(next);
        setForm(next);
        setOpen(null);
        if (relist) window.location.reload();
        else toast("Saved; reconnecting what changed");
      },
      (reason) => toast(String(reason), "danger"),
    ).finally(() => setSaving(false));
  };
  const add = (kind: Device["kind"]) => {
    const device = newDevice(kind);
    setForm({ devices: [...form.devices, device] });
    setOpen(device.id);
    setAdding(false);
  };
  const cancel = () => {
    setForm(saved);
    setOpen(null);
  };

  return (
    <div className="flex flex-col">
      <div className="divide-y divide-[var(--color-line)]">
        {form.devices.map((device) => {
          const state = states.find((each) => each.key === device.id)?.state;
          const isOpen = open === device.id;
          const shown = BANK?.key === device.id;
          const fields = device.kind === "ssh" ? SSH_FIELDS : LOCAL_FIELDS;
          return (
            <div key={device.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : device.id)} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-[var(--color-whisper)]">
                {device.kind === "local" ? <Laptop size={16} strokeWidth={1.6} className="shrink-0 text-[var(--color-ink-muted)]" /> : <Cloud size={16} strokeWidth={1.6} className="shrink-0 text-[var(--color-ink-muted)]" />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] text-[var(--color-ink)]">
                    {settingsName(device, form.devices)}
                    {shown ? <span className="text-[12px] text-[var(--color-ink-faint)]"> · this window</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 truncate text-[12px] text-[var(--color-ink-faint)]">
                    {state ? <span aria-hidden className={clsx("block size-1.5 shrink-0 rounded-full", DOT[state])} /> : null}
                    {state ? WORDS[state] : "not saved yet"}
                    {placeOf(device) ? ` · ${placeOf(device)}` : ""}
                  </span>
                </span>
                {isOpen ? <ChevronDown size={15} strokeWidth={1.7} className="text-[var(--color-ink-faint)]" /> : <ChevronRight size={15} strokeWidth={1.7} className="text-[var(--color-ink-faint)]" />}
              </button>
              {isOpen ? (
                <div className="bg-[var(--color-whisper)] pb-2 pt-1">
                  <Value field={NAME} value={device.name} editing onChange={(value) => change(device.id, "name", value)} />
                  {fields.map((each) => (
                    <Value key={each.key} field={each} value={String((device as Record<string, unknown>)[each.key] ?? "")} editing onChange={(value) => change(device.id, each.key, value)} />
                  ))}
                  <div className="flex items-center gap-1.5 px-3 pt-2">
                    <button
                      type="button"
                      disabled={saving || shown || form.devices.length < 2}
                      onClick={() => save({ devices: saved.devices.filter((each) => each.id !== device.id) })}
                      className={clsx(BUTTON, "text-[var(--color-danger)]")}
                    >
                      Remove
                    </button>
                    {shown ? <span className="text-[12px] text-[var(--color-ink-faint)]">This window shows it; open another device to remove it.</span> : null}
                    <span className="flex-1" />
                    <button type="button" onClick={cancel} className={BUTTON}>Cancel</button>
                    <button type="button" disabled={saving} onClick={() => save(form)} className={PRIMARY}>Save</button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-1 border-t border-[var(--color-line)] px-2 py-1.5">
        {adding ? (
          <>
            <span className="px-1.5 text-[13px] text-[var(--color-ink-muted)]">Add</span>
            <button type="button" onClick={() => add("ssh")} className={BUTTON}>An ssh host</button>
            <button type="button" onClick={() => add("local")} className={BUTTON}>A folder on this computer</button>
            <button type="button" onClick={() => setAdding(false)} className={BUTTON}>Cancel</button>
          </>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={clsx(BUTTON, "inline-flex items-center gap-1.5")}>
            <Plus size={15} strokeWidth={1.7} />
            Add device
          </button>
        )}
      </div>
      <SyncSettings />
    </div>
  );
}
