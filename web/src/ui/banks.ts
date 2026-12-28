/*
 * The desktop app's devices (src-tauri/src/banks.rs, Settings, Devices): any number of paperbank libraries, each on an
 * ssh host or in a folder on this computer, each with its bank (a server on a loopback port). The shell names them
 * before the page loads (and main.tsx asks again, so a device added since the window opened is there after a reload);
 * the page talks to one at a time and asks the shell only how each stands and for another try. Switching reloads the
 * page on the other device's server.
 */
import { DESKTOP, server } from "../api";
import { kept } from "../settings/registry";
import { retry } from "./retry";

export type Bank = { key: string; label: string; kind?: "ssh" | "local"; server: string; place: string };
export type BankState = Bank & { state: "idle" | "connecting" | "updating" | "installing" | "ready" | "failed"; reader?: number; /** Why an older paperbank still serves this device, when the app could not move it to its own version. */ old?: string | null; step?: string; error?: string; why?: Why; help?: string | null; again?: boolean };
/** Which kind of failure an ssh device met (src-tauri/src/ssh.rs, Trouble); "" for a library on this computer. */
export type Why = "" | "ssh" | "login" | "nokey" | "network" | "key" | "hostkey" | "changed" | "offline" | "serve";

const given = window as { __PAPERBANK_BANKS__?: Bank[]; __PAPERBANK_BANK__?: string };

export const BANKS: Bank[] = DESKTOP ? given.__PAPERBANK_BANKS__ ?? [] : [];
export const BANK: Bank | null = BANKS.find((bank) => bank.key === given.__PAPERBANK_BANK__) ?? null;
/** The devices this page is not showing: where Copy sends papers. */
export const OTHERS: Bank[] = BANKS.filter((bank) => bank.key !== BANK?.key);
export const OTHER: Bank | null = OTHERS[0] ?? null;

/** A device's kind; a shell older than kinds sent none, and its banks were "cloud" (ssh) and "local". */
export const kindOf = (bank: Bank): "ssh" | "local" => bank.kind ?? (bank.key === "local" ? "local" : "ssh");

async function shell<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

export const bankStates = () => shell<BankState[]>("bank_states");

/** connection.json, as the Settings page's Devices section edits it (src-tauri/src/connection.rs): a list of devices. */
/** `root`: the library found on the host (src/paperbank/hosting.py), kept by the shell. */
export type SshPlace = { kind: "ssh"; alias?: string; host: string; user: string; key: string; serve: string; root?: string; ssh?: string | null };
export type LocalPlace = { kind: "local"; root: string; paperbank: string };
export type Device = { id: string; name: string } & (SshPlace | LocalPlace);
export type Connection = { devices: Device[] };
export const connectionGet = () => shell<Connection>("connection_get");
export const connectionSet = (settings: Connection) => shell<void>("connection_set", { settings });

/** The system's own file or folder picker (Windows' Open dialog, macOS's panel); null when it is cancelled. */
export async function choosePath(folder: boolean, start: string): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({ directory: folder, multiple: false, defaultPath: start && !start.startsWith("~") ? start : undefined });
  return typeof chosen === "string" ? chosen : null;
}
/** The key a device's host, or a jump host before it, offers now (src-tauri/src/hostkey.rs), and trusting it as shown; none is offered when every key on the way is known. */
export type HostKey = { line: string; name: string; kind: string; fingerprint: string };
export const hostKeyScan = (place: SshPlace) => shell<HostKey[]>("host_key_scan", { place });
export const hostKeyTrust = (place: SshPlace, lines: string[]) => shell<void>("host_key_trust", { place, lines });
/** The hosts of ~/.ssh/config that are no device yet: read from the files, nothing is contacted. */
export const sshHostsFound = () => shell<string[]>("ssh_hosts_found");
export const retryBank = (key: string) => shell<void>("bank_retry", { key });

/* The device this window shows is connected again after it was not. */
const BACK = "paperbank:back";
export const cameBack = () => window.dispatchEvent(new Event(BACK));
export function onReturn(listener: () => void): () => void {
  window.addEventListener(BACK, listener);
  return () => window.removeEventListener(BACK, listener);
}

/** True when the server of the library shown answers. */
export async function serverAnswers(): Promise<boolean> {
  try {
    return (await fetch(server("/api/ping"), { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/** For a page that shows a failure, until it is stopped: `listener` loads it again when the device is said to be back, and by itself whenever the server answers (retry.ts). */
export function onBack(listener: () => void): () => void {
  const forget = onReturn(listener);
  const stop = retry(serverAnswers, listener);
  return () => {
    forget();
    stop();
  };
}

/** The host's short name: li.fuzhi@fornax.nus.edu.sg is fornax; an address such as 172.20.6.26 stays whole. */
function hostName(place: string): string {
  const host = place.split("@").pop() ?? place;
  if (/^[\d.]+$|:/.test(host)) return host;
  return host.split(".")[0] || place;
}

/** The last part of a folder's path: D:/papers/lab is lab. */
function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** How a device is named on screen: the name given it in Settings, else "This device" (with its folder when this computer has several), or "Cloud (fornax)" after its ssh host. */
export function deviceName(bank: Bank): string {
  if (bank.label.trim()) return bank.label.trim();
  if (kindOf(bank) === "ssh") return `Cloud (${hostName(bank.place)})`;
  const locals = BANKS.filter((each) => kindOf(each) === "local" && !each.label.trim());
  return locals.length > 1 && bank.place ? `This device (${folderName(bank.place)})` : "This device";
}

/** The same name inside a sentence: "Copy to this device", "Copy to Cloud (fornax)". */
export function deviceInSentence(bank: Bank): string {
  const name = deviceName(bank);
  return name.startsWith("This device") ? `t${name.slice(1)}` : name;
}

/** A device's settings as one line: me@host, or its folder. */
export function placeOf(device: Device): string {
  if (device.kind === "ssh" && device.alias) return device.alias;
  return device.kind === "ssh" ? (device.host ? `${device.user ? `${device.user}@` : ""}${device.host}` : "") : device.root;
}

/** The name a device in the settings goes by, as deviceName gives it for a bank. */
export function settingsName(device: Device, all: Device[]): string {
  if (device.name.trim()) return device.name.trim();
  const host = device.kind === "ssh" ? device.alias || device.host : "";
  if (device.kind === "ssh") return host ? `Cloud (${hostName(host)})` : "New ssh host";
  const locals = all.filter((each) => each.kind === "local" && !each.name.trim());
  return locals.length > 1 ? `This device (${folderName(device.root)})` : "This device";
}

/** Show the other bank: remembered for the next start, and the page reloads on its server at the Library. */
export function switchBank(key: string): void {
  try {
    localStorage.setItem(kept.bank.key, key);
  } catch {
    /* a page that keeps nothing still switches until the next start */
  }
  window.location.assign("/");
}

const newId = (kind: Device["kind"]) => `${kind}-${Math.random().toString(36).slice(2, 8)}`;

export function newDevice(kind: Device["kind"], alias = ""): Device {
  return kind === "ssh"
    ? { id: newId(kind), name: "", kind, alias, host: "", user: "", key: "", serve: "paperbank serve --ensure", ssh: null }
    : { id: newId(kind), name: "", kind, root: "~/Documents/paperbank", paperbank: "paperbank" };
}

/** Make a device and show it: the one click for a host of the ssh settings, or for this computer when it is not in the list. */
export async function addAndOpen(device: Device): Promise<void> {
  const { devices } = await connectionGet();
  await connectionSet({ devices: [...devices, device] });
  switchBank(device.id);
}

/** Whether a bank's server answers now. */
export async function answers(bank: Bank): Promise<boolean> {
  try {
    const reply = await fetch(`${bank.server}/api/ping`);
    return reply.ok;
  } catch {
    return false;
  }
}
