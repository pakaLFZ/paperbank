/*
 * Before the app's modules load in the desktop app: ask the shell for its devices as they are now, so a window
 * reloaded after a device was added or removed in Settings shows the list as it stands, not as it was when the window
 * opened (the window's start script, src-tauri/src/window.rs, was written then). This module imports nothing of the
 * app, so nothing reads the device list before it is set.
 */
type Given = { __PAPERBANK_BANKS__?: { key: string; server: string }[]; __PAPERBANK_BANK__?: string; __PAPERBANK_SERVER__?: string };

export async function refreshBanks(): Promise<void> {
  const given = window as Given;
  if (!given.__PAPERBANK_BANKS__) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const states = await invoke<{ key: string; label: string; kind: string; server: string; place: string }[]>("bank_states");
    if (!states.length) return;
    const banks = states.map(({ key, label, kind, server, place }) => ({ key, label, kind, server, place }));
    let chosen: string | null = null;
    try {
      chosen = localStorage.getItem("paperbank.bank");
    } catch {
      /* nothing kept */
    }
    const bank = banks.find((each) => each.key === chosen) ?? banks.find((each) => each.key === given.__PAPERBANK_BANK__) ?? banks[0];
    given.__PAPERBANK_BANKS__ = banks;
    given.__PAPERBANK_BANK__ = bank.key;
    given.__PAPERBANK_SERVER__ = bank.server;
    await invoke("bank_use", { key: bank.key });
  } catch {
    /* the start script's list stands */
  }
}
