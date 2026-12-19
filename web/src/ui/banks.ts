/*
 * The desktop app's two banks (src-tauri/src/banks.rs): Cloud, a library on an ssh host, and Local, a library on this
 * computer. The shell names them and their servers before the page loads; the page talks to one at a time and asks
 * the shell only how each stands and for another try. Switching reloads the page on the other bank's server.
 */
import { DESKTOP } from "../api";
import { kept } from "../settings/registry";

export type Bank = { key: string; label: string; server: string; place: string };
export type BankState = Bank & { state: "connecting" | "ready" | "failed"; reader?: number; error?: string };

const given = window as { __PAPERBANK_BANKS__?: Bank[]; __PAPERBANK_BANK__?: string };

export const BANKS: Bank[] = DESKTOP ? given.__PAPERBANK_BANKS__ ?? [] : [];
export const BANK: Bank | null = BANKS.find((bank) => bank.key === given.__PAPERBANK_BANK__) ?? null;
/** The bank this page is not showing: where Copy sends papers. */
export const OTHER: Bank | null = BANKS.find((bank) => bank.key !== BANK?.key) ?? null;

async function shell<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

export const bankStates = () => shell<BankState[]>("bank_states");

/** connection.json, as the Settings page's Device section edits it (src-tauri/src/connection.rs). */
export type Connection = {
  cloud: { host: string; user: string; key: string; serve: string; ssh?: string | null };
  local: { root: string; paperbank: string };
};
export const connectionGet = () => shell<Connection>("connection_get");
export const connectionSet = (settings: Connection) => shell<void>("connection_set", { settings });

/** The system's own file or folder picker (Windows' Open dialog, macOS's panel); null when it is cancelled. */
export async function choosePath(folder: boolean, start: string): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const chosen = await open({ directory: folder, multiple: false, defaultPath: start && !start.startsWith("~") ? start : undefined });
  return typeof chosen === "string" ? chosen : null;
}
/** The Cloud host's key in ~/.ssh/known_hosts (src-tauri/src/hostkey.rs): known, offered now, trusted as shown. */
export type HostKey = { line: string; kind: string; fingerprint: string };
export const hostKeyKnown = (host: string) => shell<boolean>("host_key_known", { host });
export const hostKeyScan = (host: string) => shell<HostKey[]>("host_key_scan", { host });
export const hostKeyTrust = (host: string, lines: string[]) => shell<void>("host_key_trust", { host, lines });
export const retryBank = (key: string) => shell<void>("bank_retry", { key });

/* The device this window shows is connected again after it was not: pages that showed a failure load again. */
const BACK = "paperbank:back";
export const cameBack = () => window.dispatchEvent(new Event(BACK));
export function onBack(listener: () => void): () => void {
  window.addEventListener(BACK, listener);
  return () => window.removeEventListener(BACK, listener);
}

/** The host's short name: li.fuzhi@fornax.nus.edu.sg is fornax; an address such as 172.20.6.26 stays whole. */
function hostName(place: string): string {
  const host = place.split("@").pop() ?? place;
  if (/^[\d.]+$|:/.test(host)) return host;
  return host.split(".")[0] || place;
}

/** How a bank is named on screen: "This device", or "Cloud (fornax)" after its ssh host. */
export function deviceName(bank: Bank): string {
  return bank.key === "local" ? "This device" : `Cloud (${hostName(bank.place)})`;
}

/** The same name inside a sentence: "Copy to this device", "Copy to Cloud (fornax)". */
export function deviceInSentence(bank: Bank): string {
  return bank.key === "local" ? "this device" : deviceName(bank);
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

/** Whether a bank's server answers now. */
export async function answers(bank: Bank): Promise<boolean> {
  try {
    const reply = await fetch(`${bank.server}/api/ping`);
    return reply.ok;
  } catch {
    return false;
  }
}
