import { useEffect, useState, type ReactNode } from "react";
import { field, LOCAL_FIELDS, SSH_FIELDS, SSH_PROGRAM, Value, type Field } from "../settings/DeviceValue";
import { connectionGet, connectionSet, retryBank, type Connection, type Device, type Why } from "./banks";

type Step = "login" | "key" | "serve" | "ssh" | "program" | "root";

const CLOUD = SSH_FIELDS;
const LOCAL = LOCAL_FIELDS;
const SSH = SSH_PROGRAM;

const STEPS: Partial<Record<Why, Step>> = { login: "login", nokey: "key", key: "key", ssh: "ssh", serve: "serve", missing: "serve", offline: "serve" };

/** Which setting a failure points at (spec/app/desktop.md). */
function failedStep(kind: Device["kind"], why: Why, error: string): Step | undefined {
  if (kind === "local") return /cannot run/.test(error) ? "program" : "root";
  return STEPS[why];
}

const ADVICE: Record<Step, string> = {
  login: "Fill in the host's name or address and your login on it.",
  key: "The host refused this key, or the file is not there. Choose your private key file, or leave it empty for ssh's own keys; its public half (the .pub file) must be in ~/.ssh/authorized_keys on the host.",
  serve: "The login worked, but the host did not start its paperbank reader. The start command is run there through bash -lc.",
  ssh: "The ssh program could not be run. Leave it empty to use ssh from PATH, or choose the program.",
  program: "The paperbank program could not be run. Leave it as paperbank to use the app's own (set up on first launch), or choose the program itself, such as ~/.local/bin/paperbank: an app started from the Dock or Finder has no shell PATH.",
  root: "The local paperbank did not start its reader. Check the library folder; a new folder is made into a library the first time.",
};

const PRIMARY = "h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90 disabled:opacity-50";

function StepBox({ title, failed, children }: { title: string; failed: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-[var(--radius-control)] py-2 ${failed ? "bg-[var(--color-hover)]" : ""}`}>
      <p className="flex items-baseline gap-2 px-3 text-[13px] font-medium text-[var(--color-ink)]">
        {title}
        {failed ? <span className="ml-auto text-[12px] font-medium text-[var(--color-danger)]">Look here first</span> : null}
      </p>
      {children}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-3 pt-1 text-[13px] leading-relaxed text-[var(--color-ink-muted)]">{children}</p>;
}

/**
 * A device's connection settings where it fails to connect (NotConnected): ssh's own words, then every setting, editable in place, with
 * the one the failure points at marked. Save and connect writes connection.json and connects again.
 */
export function SetupGuide({ bank, why, error }: { bank: string; why: Why; error: string }) {
  const [form, setForm] = useState<Connection | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    connectionGet().then(setForm, (reason) => setProblem(String(reason)));
  }, []);

  const device = form?.devices.find((each) => each.id === bank) ?? null;
  const failed = failedStep(device?.kind ?? (bank === "local" ? "local" : "ssh"), why, error);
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
      {error.trim() ? <p className="select-text whitespace-pre-wrap break-words rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3 py-2 font-[family-name:var(--font-mono)] text-[12px] leading-relaxed text-[var(--color-ink-muted)] shadow-[var(--card-lift)]">{error.trim()}</p> : null}
      {device?.kind === "ssh" ? (
        <>
          {device.alias ? (
            <StepBox title="Host" failed={failed === "key"}>
              <Note>{`Host ${device.alias} in ~/.ssh/config. Its address, user and keys are read from there at each connect.`}</Note>
            </StepBox>
          ) : (
            <>
              <StepBox title="Host and user" failed={failed === "login"}>
                {advice("login")}
                {row(field(CLOUD, "host"))}
                {row(field(CLOUD, "user"))}
              </StepBox>
              <StepBox title="Key" failed={failed === "key"}>
                {advice("key")}
                {row(field(CLOUD, "key"))}
              </StepBox>
            </>
          )}
          <StepBox title="paperbank on the host" failed={failed === "serve"}>
            {advice("serve")}
            {row(field(CLOUD, "serve"))}
          </StepBox>
          <StepBox title="Advanced" failed={failed === "ssh"}>
            {advice("ssh")}
            {row(SSH)}
          </StepBox>
        </>
      ) : null}
      {device?.kind === "local" ? (
        <>
          <StepBox title="paperbank program" failed={failed === "program"}>
            {advice("program")}
            {row(field(LOCAL, "paperbank"))}
          </StepBox>
          <StepBox title="Library folder" failed={failed === "root"}>
            {advice("root")}
            {row(field(LOCAL, "root"))}
          </StepBox>
        </>
      ) : null}
      {problem ? <Note>{problem}</Note> : null}
      <div className="flex gap-1.5 pt-1">
        <button type="button" disabled={saving || !form} onClick={connect} className={PRIMARY}>
          Save and connect
        </button>
      </div>
    </div>
  );
}
