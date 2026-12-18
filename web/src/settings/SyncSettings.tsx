import { ArrowLeftRight, ArrowRight } from "lucide-react";
import { useState } from "react";
import { copiedText, copyPapers, lacking } from "../library/copy";
import { BANKS, deviceName, type Bank } from "../ui/banks";
import { toast } from "../ui/toast";

type Run = { label: string; done: number; total: number };

/**
 * Sync between the two libraries: copy the papers one side lacks, with their notes, one way or both ways. Papers both
 * sides hold are left as they are; a paper copied whole is never ingested or analysed again (transfer.py).
 */
export function SyncSettings() {
  const [run, setRun] = useState<Run | null>(null);
  const cloud = BANKS.find((bank) => bank.key === "cloud");
  const local = BANKS.find((bank) => bank.key === "local");
  if (!cloud || !local) return null;

  const copyAcross = async (from: Bank, to: Bank) => {
    setRun({ label: `${deviceName(from)} to ${deviceName(to)}`, done: 0, total: 0 });
    const ids = await lacking(from, to);
    setRun({ label: `${deviceName(from)} to ${deviceName(to)}`, done: 0, total: ids.length });
    const copied = await copyPapers(ids, to, (done) => setRun((was) => was && { ...was, done }), from);
    toast(ids.length ? copiedText(copied, to) : `${deviceName(to)} already holds every paper of ${deviceName(from)}`);
  };
  const start = (ways: [Bank, Bank][]) => {
    if (run) return;
    (async () => {
      for (const [from, to] of ways) await copyAcross(from, to);
    })()
      .catch((reason: Error) => toast(`Sync stopped: ${reason.message}`, "danger"))
      .finally(() => setRun(null));
  };

  const ROW = "flex h-10 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-left text-[14px] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-whisper)] disabled:opacity-50 [&>svg]:shrink-0 [&>svg]:text-[var(--color-ink-muted)]";
  return (
    <section className="mt-8">
      <h2 className="mb-2 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Sync</h2>
      <p className="px-3 pb-2 text-[13px] text-[var(--color-ink-muted)]">Copies the papers one side lacks, whole and with their notes. Papers both sides hold stay as they are.</p>
      <button type="button" className={ROW} disabled={Boolean(run)} onClick={() => start([[cloud, local]])}>
        <ArrowRight size={15} strokeWidth={1.6} />
        {deviceName(cloud)} to {deviceName(local).toLowerCase()}
      </button>
      <button type="button" className={ROW} disabled={Boolean(run)} onClick={() => start([[local, cloud]])}>
        <ArrowRight size={15} strokeWidth={1.6} />
        {deviceName(local)} to {deviceName(cloud)}
      </button>
      <button type="button" className={ROW} disabled={Boolean(run)} onClick={() => start([[cloud, local], [local, cloud]])}>
        <ArrowLeftRight size={15} strokeWidth={1.6} />
        Both ways
      </button>
      {run ? (
        <p className="relative mx-3 mt-2 h-8 overflow-hidden rounded-[var(--radius-control)] px-3 text-[13px] leading-8 text-[var(--color-ink-muted)]">
          <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--color-hover)] transition-[width]" style={{ width: run.total ? `${(run.done / run.total) * 100}%` : "0%" }} />
          <span className="relative">{run.total ? `${run.label}: ${run.done} of ${run.total}` : `${run.label}: comparing the libraries`}</span>
        </p>
      ) : null}
    </section>
  );
}
