import { ArrowLeftRight, ArrowRight } from "lucide-react";
import { useState } from "react";
import { copiedText, copyPapers, lacking } from "../library/copy";
import { BANK, BANKS, deviceName, type Bank } from "../ui/banks";
import { toast } from "../ui/toast";

type Run = { label: string; done: number; total: number };

const SELECT = "h-8 min-w-0 flex-1 rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2 text-[13px] text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none";
const BUTTON = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] disabled:opacity-50";

/**
 * Sync between any two devices (Settings, Devices): copy the papers one lacks, with their notes, one way or both ways.
 * Papers both hold are left as they are; a paper copied whole is never ingested or analysed again (transfer.py).
 */
export function SyncSettings() {
  const [run, setRun] = useState<Run | null>(null);
  const [from, setFrom] = useState(BANK?.key ?? BANKS[0]?.key ?? "");
  const [to, setTo] = useState(BANKS.find((bank) => bank.key !== (BANK?.key ?? BANKS[0]?.key))?.key ?? "");
  if (BANKS.length < 2) return null;
  const a = BANKS.find((bank) => bank.key === from);
  const b = BANKS.find((bank) => bank.key === to);

  const copyAcross = async (source: Bank, target: Bank) => {
    const label = `${deviceName(source)} to ${deviceName(target)}`;
    setRun({ label, done: 0, total: 0 });
    const ids = await lacking(source, target);
    setRun({ label, done: 0, total: ids.length });
    const copied = await copyPapers(ids, target, (done) => setRun((was) => was && { ...was, done }), source);
    toast(ids.length ? copiedText(copied, target) : `${deviceName(target)} already holds every paper of ${deviceName(source)}`);
  };
  const start = (ways: [Bank, Bank][]) => {
    if (run) return;
    (async () => {
      for (const [source, target] of ways) await copyAcross(source, target);
    })()
      .catch((reason: Error) => toast(`Sync stopped: ${reason.message}`, "danger"))
      .finally(() => setRun(null));
  };
  const options = BANKS.map((bank) => (
    <option key={bank.key} value={bank.key}>
      {deviceName(bank)}
    </option>
  ));
  const fine = Boolean(a && b && a.key !== b.key);

  return (
    <div className="border-t border-[var(--color-line)] px-3.5 py-2.5">
      <p className="text-[13px] font-medium text-[var(--color-ink)]">Sync</p>
      <p className="pb-2 text-[12px] text-[var(--color-ink-faint)]">Copies the papers one device lacks, whole and with their notes. Papers both hold stay as they are.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="From" value={from} onChange={(event) => setFrom(event.target.value)} className={SELECT}>
          {options}
        </select>
        <ArrowRight size={15} strokeWidth={1.6} className="shrink-0 text-[var(--color-ink-faint)]" />
        <select aria-label="To" value={to} onChange={(event) => setTo(event.target.value)} className={SELECT}>
          {options}
        </select>
      </div>
      <div className="flex gap-1 pt-2">
        <button type="button" className={BUTTON} disabled={Boolean(run) || !fine} onClick={() => a && b && start([[a, b]])}>
          <ArrowRight size={15} strokeWidth={1.6} />
          Copy across
        </button>
        <button type="button" className={BUTTON} disabled={Boolean(run) || !fine} onClick={() => a && b && start([[a, b], [b, a]])}>
          <ArrowLeftRight size={15} strokeWidth={1.6} />
          Both ways
        </button>
      </div>
      {run ? (
        <p className="relative mt-2 h-8 overflow-hidden rounded-[var(--radius-control)] px-3 text-[13px] leading-8 text-[var(--color-ink-muted)]">
          <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--color-hover)]" style={{ width: run.total ? `${(run.done / run.total) * 100}%` : "0%" }} />
          <span className="relative">{run.total ? `${run.label}: ${run.done} of ${run.total}` : `${run.label}: comparing the libraries`}</span>
        </p>
      ) : null}
    </div>
  );
}
