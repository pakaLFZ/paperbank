import { useEffect, useState, type ReactNode } from "react";
import { field, LOCAL_FIELDS, SSH_FIELDS, SSH_PROGRAM, Value, type Field } from "../settings/DeviceValue";
import { connectionGet, connectionSet, hostKeyKnown, hostKeyScan, hostKeyTrust, retryBank, type Connection, type Device, type HostKey } from "./banks";

type Step = "network" | "login" | "key" | "hostkey" | "serve" | "ssh" | "program" | "root";

const CLOUD = SSH_FIELDS;
const LOCAL = LOCAL_FIELDS;
const SSH = SSH_PROGRAM;

/** Which step a failure points at, from the words ssh, the shell or paperbank used (spec/app/desktop.md). */
function failedStep(kind: Device["kind"], error: string): Step {
  if (kind === "local") return /cannot run/.test(error) ? "program" : "root";
  if (/cannot run ssh/.test(error)) return "ssh";
  if (/Fill in the host|Fill in "cloud"/.test(error)) return "login";
  if (/No key file|Permission denied/.test(error)) return "key";
  if (/Host key verification failed|host key is known|HOST IDENTIFICATION HAS CHANGED/i.test(error)) return "hostkey";
  if (/Could not resolve hostname|timed out|No route|Network is unreachable|Connection refused|Connection closed/i.test(error)) return "network";
  return "serve";
}

const ADVICE: Record<Step, string> = {
  network: "This computer could not reach the host. Join the network it lives on (the VPN, for a university or company host), check the host name, then connect again.",
  login: "Fill in the host's name or address and your login on it.",
  key: "The host refused this key, or the file is not there. Choose your private key file; its public half (the .pub file) must be in ~/.ssh/authorized_keys on the host.",
  hostkey: "This computer does not know the host's key yet, so ssh refused to log in. Fetch the key, check its fingerprint with the host's administrator or another computer you trust, then trust it.",
  serve: "The login worked, but the host did not start its paperbank reader. paperbank must be installed there and on the login shell's PATH; the start command is run through bash -lc.",
  ssh: "The ssh program could not be run. Leave it empty to use ssh from PATH, or choose the program.",
  program: "The paperbank program could not be run. Leave it as paperbank to use the app's own (set up on first launch), or choose the program itself, such as ~/.local/bin/paperbank: an app started from the Dock or Finder has no shell PATH.",
  root: "The local paperbank did not start its reader. Check the library folder; a new folder is made into a library the first time.",
};

const PRIMARY = "h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50";
const QUIET = "h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] disabled:opacity-50";

function StepBox({ number, title, failed, children }: { number: string; title: string; failed: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-[var(--radius-control)] py-2 ${failed ? "bg-[var(--color-hover)]" : ""}`}>
      <p className="flex items-baseline gap-2 px-3 text-[13px] font-medium text-[var(--color-ink)]">
        <span className="text-[var(--color-ink-faint)]">{number}</span>
        {title}
        {failed ? <span className="ml-auto text-[12px] font-medium text-[var(--color-danger)]">This step failed</span> : null}
      </p>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-3 pt-1 text-[13px] leading-relaxed text-[var(--color-ink-muted)]">{children}</p>;
}

/** The Host key step: known or not, the keys the host offers with their fingerprints, and Trust for exactly those. */
function HostKeyStep({ host }: { host: string }) {
  const [known, setKnown] = useState<boolean | null>(null);
  const [offered, setOffered] = useState<HostKey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    setOffered(null);
    setProblem("");
    if (!host.trim()) return setKnown(null);
    hostKeyKnown(host.trim()).then(setKnown, (reason) => setProblem(String(reason)));
  }, [host]);

  const fetchKeys = () => {
    setBusy(true);
    setProblem("");
    hostKeyScan(host.trim()).then(setOffered, (reason) => setProblem(String(reason))).finally(() => setBusy(false));
  };
  const trust = () => {
    if (!offered) return;
    setBusy(true);
    hostKeyTrust(host.trim(), offered.map((each) => each.line)).then(
      () => {
        setKnown(true);
        setOffered(null);
      },
      (reason) => setProblem(String(reason)),
    ).finally(() => setBusy(false));
  };

  return (
    <>
      <Note>
        {!host.trim()
          ? "Fill in Host first."
          : known
            ? `~/.ssh/known_hosts knows ${host.trim()}. If ssh says the host's identification has changed, ask its administrator why before removing the old line (ssh-keygen -R ${host.trim()} in a terminal).`
            : `~/.ssh/known_hosts does not know ${host.trim()} yet.`}
      </Note>
      {offered ? (
        <div className="mx-3 mt-2 flex flex-col gap-1 rounded-[var(--radius-control)] bg-[var(--color-surface)] p-2 shadow-[var(--card-lift)]">
          {offered.map((each) => (
            <span key={each.line} className="flex gap-3 font-[family-name:var(--font-mono)] text-[12px]">
              <span className="w-[150px] shrink-0 text-[var(--color-ink-muted)]">{each.kind}</span>
              <span className="min-w-0 select-text break-all text-[var(--color-ink)]">{each.fingerprint}</span>
            </span>
          ))}
        </div>
      ) : null}
      {problem ? <Note>{problem}</Note> : null}
      {host.trim() && !known ? (
        <div className="flex gap-1.5 px-3 pt-2">
          <button type="button" disabled={busy} onClick={fetchKeys} className={QUIET}>
            {offered ? "Fetch again" : "Fetch host key"}
          </button>
          {offered ? (
            <button type="button" disabled={busy} onClick={trust} className={PRIMARY}>
              Trust this host
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * Shown when a device fails to connect: the reason, then every step that device needs, in order and editable in place, with
 * the step the error points at marked. Try again connects the bank again as it is set; Save and connect writes connection.json first.
 */
export function SetupGuide({ bank, error, other }: { bank: string; error: string; other: ReactNode }) {
  const [form, setForm] = useState<Connection | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    connectionGet().then(setForm, (reason) => setProblem(String(reason)));
  }, []);

  const device = form?.devices.find((each) => each.id === bank) ?? null;
  const failed = failedStep(device?.kind ?? (bank === "local" ? "local" : "ssh"), error);
  const read = (each: Field) => (device ? String((device as Record<string, unknown>)[each.key] ?? "") : "");
  const write = (each: Field, value: string) =>
    form && setForm({ devices: form.devices.map((one) => (one.id === bank ? ({ ...one, [each.key]: value } as Device) : one)) });
  const row = (each: Field) => <Value key={each.key} field={each} value={read(each)} editing onChange={(value) => write(each, value)} />;
  const advice = (step: Step) => (failed === step ? <Note>{ADVICE[step]}</Note> : null);

  const connect = () => {
    if (!form) return;
    const settings: Connection = {
      devices: form.devices.map((one) => (one.kind === "ssh" ? { ...one, ssh: one.ssh?.trim() ? one.ssh.trim() : null } : one)),
    };
    setSaving(true);
    setProblem("");
    connectionGet()
      .then(async (before) => {
        await connectionSet(settings);
        const was = before.devices.find((one) => one.id === bank);
        const now = settings.devices.find((one) => one.id === bank);
        if (JSON.stringify(was) === JSON.stringify(now)) await retryBank(bank);
      })
      .catch((reason) => setProblem(String(reason)))
      .finally(() => setSaving(false));
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="whitespace-pre-wrap break-words rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3 py-2 font-[family-name:var(--font-mono)] text-[12px] leading-relaxed text-[var(--color-ink-muted)] shadow-[var(--card-lift)]">{error.trim()}</p>
      {device?.kind === "ssh" ? (
        <>
          <StepBox number="1" title="Network" failed={failed === "network"}>
            <Note>The host must be reachable from this computer: on its network, or through its VPN.</Note>
            {advice("network")}
          </StepBox>
          <StepBox number="2" title="Host and user" failed={failed === "login"}>
            {advice("login")}
            {row(field(CLOUD, "host"))}
            {row(field(CLOUD, "user"))}
          </StepBox>
          <StepBox number="3" title="Key" failed={failed === "key"}>
            {advice("key")}
            {row(field(CLOUD, "key"))}
          </StepBox>
          <StepBox number="4" title="Host key" failed={failed === "hostkey"}>
            {advice("hostkey")}
            <HostKeyStep host={device.host} />
          </StepBox>
          <StepBox number="5" title="paperbank on the host" failed={failed === "serve"}>
            {advice("serve")}
            {row(field(CLOUD, "serve"))}
          </StepBox>
          <StepBox number="" title="Advanced" failed={failed === "ssh"}>
            {advice("ssh")}
            {row(SSH)}
          </StepBox>
        </>
      ) : null}
      {device?.kind === "local" ? (
        <>
          <StepBox number="1" title="paperbank program" failed={failed === "program"}>
            {advice("program")}
            {row(field(LOCAL, "paperbank"))}
          </StepBox>
          <StepBox number="2" title="Library folder" failed={failed === "root"}>
            {advice("root")}
            {row(field(LOCAL, "root"))}
          </StepBox>
        </>
      ) : null}
      {problem ? <Note>{problem}</Note> : null}
      <div className="flex gap-1.5 pt-1">
        <button type="button" disabled={saving} onClick={() => void retryBank(bank).catch((reason) => setProblem(String(reason)))} className={PRIMARY}>
          Try again
        </button>
        <button type="button" disabled={saving || !form} onClick={connect} className={QUIET}>
          Save and connect
        </button>
        {other}
      </div>
    </div>
  );
}
