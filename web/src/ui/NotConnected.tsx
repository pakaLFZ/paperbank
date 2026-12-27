import { Check, ChevronDown, ChevronRight, Copy } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState } from "react";
import { BANK, connectionGet, deviceName, hostKeyScan, hostKeyTrust, retryBank, setUpBank, type BankState, type HostKey, type SshPlace, type Why } from "./banks";
import { IconButton } from "./controls";
import { DeviceList } from "./DeviceList";
import { SetupGuide } from "./SetupGuide";

export const PRIMARY = "h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50";
export const QUIET = "h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] disabled:opacity-50";

const WHAT: Record<Why, string> = {
  "": "The library on this computer did not start.",
  ssh: "This computer could not run ssh for it.",
  login: "The host or the user is missing.",
  nokey: "Its key file is not where it was.",
  network: "The host did not answer. Check the network, or the VPN it needs.",
  key: "The host refused the login.",
  hostkey: "This computer has not met this host before.",
  changed: "The host shows another key than the one this computer knows. Ask whoever runs it why before you go on.",
  missing: "",
  offline: "The host has no internet, so paperbank could not be fetched there. Install it there by hand, then reconnect.",
  serve: "The login worked, but paperbank did not start there.",
};

export function ChangeDevice() {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={QUIET}>Change device</button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} collisionPadding={12} className="glass z-[70] w-[min(320px,calc(100vw-24px))] rounded-[var(--radius-menu)] p-1">
          <DeviceList />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A command to run once in a terminal, with its copy button. */
function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  return (
    <span className="flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--color-whisper)] py-1 pl-3 pr-1 text-left">
      <code className="min-w-0 flex-1 select-text break-all font-[family-name:var(--font-mono)] text-[12px] text-[var(--color-ink)]">{text}</code>
      <IconButton label={copied ? "Copied" : "Copy"} onClick={copy}>{copied ? <Check size={15} strokeWidth={1.7} /> : <Copy size={15} strokeWidth={1.6} />}</IconButton>
    </span>
  );
}

/** The new host's key with its fingerprint, and Trust for exactly that key; then the device connects. */
function NewHostKey({ bank }: { bank: string }) {
  const [place, setPlace] = useState<SshPlace | null>(null);
  const [keys, setKeys] = useState<HostKey[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    connectionGet()
      .then(async ({ devices }) => {
        const device = devices.find((each) => each.id === bank);
        if (device?.kind !== "ssh") return;
        setPlace(device);
        setKeys(await hostKeyScan(device));
      })
      .catch((reason) => setProblem(String(reason)));
  }, [bank]);
  const trust = () => {
    if (!place || !keys) return;
    const lines: string[] = [];
    for (const each of keys) lines.push(each.line);
    hostKeyTrust(place, lines).then(() => retryBank(bank)).catch((reason) => setProblem(String(reason)));
  };
  if (problem) return <p className="whitespace-pre-wrap text-[var(--color-ink-muted)]">{problem}</p>;
  if (!keys?.length) return <p className="text-[var(--color-ink-faint)]">{keys ? "Its key is known now. Reconnect." : "Asking it for its key"}</p>;
  return (
    <>
      <p className="text-[var(--color-ink-muted)]">Compare this fingerprint with one you trust, from whoever runs the host.</p>
      <div className="rounded-[var(--radius-control)] bg-[var(--color-whisper)] px-3 py-2 text-left font-[family-name:var(--font-mono)] text-[12px]">
        {keys.map((each) => (
          <p key={each.line} className="select-text break-all text-[var(--color-ink)]">
            <span className="text-[var(--color-ink-muted)]">{each.name} {each.kind}</span>
            <br />
            {each.fingerprint}
          </p>
        ))}
      </div>
      <button type="button" onClick={trust} className={`${PRIMARY} self-center`}>Trust and connect</button>
    </>
  );
}

/**
 * What the window says when its device is not connected, or asks before it can be: in a few words, with Reconnect and Change device always there, and the connection's settings and ssh's own words folded below.
 */
export function NotConnected({ state, trying = false, onAsIs }: { state: BankState; trying?: boolean; onAsIs: () => void }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const name = BANK ? deviceName(BANK) : "the library";
  const why = state.why ?? "";
  const old = state.state === "ready";
  const asks = old || why === "missing";
  const run = (does: Promise<void>) => void does.catch((reason) => setProblem(String(reason)));
  return (
    <div className="flex flex-col gap-3 text-center text-[14px] leading-relaxed">
      <p className="text-[15px] font-medium text-[var(--color-ink)]">
        {old ? `Update paperbank on ${name}?` : why === "missing" ? `Set up paperbank on ${name}?` : `${name} is not connected`}
      </p>
      <p className="text-[var(--color-ink-muted)]">
        {old ? "The one there is older than this app needs." : why === "missing" ? "It goes into your home folder there, no admin rights needed." : WHAT[why]}
        {trying ? " Connecting…" : state.again ? " It is tried again by itself." : ""}
      </p>
      {state.help ? (
        <>
          <p className="text-[var(--color-ink-muted)]">Your key has a passphrase. Run this once in a terminal, then reconnect.</p>
          <Command text={state.help} />
        </>
      ) : null}
      {why === "hostkey" ? <NewHostKey bank={state.key} /> : null}
      {problem ? <p className="text-[var(--color-danger)]">{problem}</p> : null}
      <div className="flex flex-wrap justify-center gap-1.5">
        {asks ? <button type="button" disabled={trying} onClick={() => run(setUpBank(state.key))} className={PRIMARY}>{old ? "Update" : "Set up"}</button> : null}
        {old ? <button type="button" onClick={onAsIs} className={QUIET}>Open it as it is</button> : null}
        {old ? null : <button type="button" disabled={trying} onClick={() => run(retryBank(state.key))} className={asks || why === "hostkey" ? QUIET : PRIMARY}>Reconnect</button>}
        <ChangeDevice />
      </div>
      {old ? null : (
        <div className="text-left">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${QUIET} mx-auto flex items-center gap-1`}>
            {open ? <ChevronDown size={14} strokeWidth={1.7} /> : <ChevronRight size={14} strokeWidth={1.7} />}
            Connection settings
          </button>
          {open ? <SetupGuide bank={state.key} why={why} error={state.error ?? ""} /> : null}
        </div>
      )}
    </div>
  );
}
