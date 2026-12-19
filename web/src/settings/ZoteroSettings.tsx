import { Copy, Download, FileDown, FileUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, server, type ZoteroJob, type ZoteroState } from "../api";
import { toast } from "../ui/toast";

const BUTTON = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] disabled:opacity-50";
const FIELD = "h-8 min-w-0 flex-1 rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2 text-[13px] text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none placeholder:text-[var(--color-ink-faint)]";
const POLL_MS = 600;

const MENDELEY_PROMPT =
  "Move my Mendeley library into paperbank, with its highlights and notes. Mendeley's own database is encrypted, so go through Zotero: make sure Zotero is installed (zotero.org), then ask me to choose File, Import..., Mendeley Reference Manager (online import) in Zotero and sign in to Mendeley, since that step needs my login. When I say it is done, run `paperbank zotero import` and tell me how many papers, marks and notes came in and what is waiting in review.";

const PROMPTS = [
  {
    name: "Import",
    text: "Import my Zotero library into paperbank: run `paperbank zotero import` (add `--from <folder>` if Zotero's data directory is not ~/Zotero), then tell me how many papers, marks and notes came in and what is waiting in review.",
  },
  {
    name: "Mendeley",
    text: MENDELEY_PROMPT,
  },
  {
    name: "Export",
    text: "Export my paperbank library for Zotero: run `paperbank zotero export --out ~/Downloads/paperbank-for-zotero.zip`, then tell me how to import it in Zotero.",
  },
];

function AgentPrompts() {
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast("Prompt copied"),
      () => toast("Could not copy the prompt", "danger"),
    );
  return (
    <div className="px-3.5 py-2.5">
      <p className="text-[13px] font-medium text-[var(--color-ink)]">Ask your agent</p>
      <p className="pb-1.5 text-[12px] leading-snug text-[var(--color-ink-faint)]">Import and export are paperbank commands and MCP tools, so an agent can do them. Paste one of these to it.</p>
      {PROMPTS.map((prompt) => (
        <div key={prompt.name} className="mt-1.5 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--color-whisper)] px-2.5 py-2">
          <p className="min-w-0 flex-1 select-text text-[12px] leading-snug text-[var(--color-ink-muted)]">{prompt.text}</p>
          <button type="button" aria-label={`Copy the ${prompt.name.toLowerCase()} prompt`} onClick={() => void copy(prompt.text)} className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]">
            <Copy size={14} strokeWidth={1.6} />
          </button>
        </div>
      ))}
    </div>
  );
}

const PHASE: Record<string, string> = {
  reading: "Reading the Zotero library",
  filing: "Filing papers",
  marks: "Placing marks and notes",
  writing: "Writing papers with their marks",
};

function Progress({ job, label }: { job: ZoteroJob; label: string }) {
  const share = job.total ? job.done / job.total : 0;
  const words = PHASE[job.phase ?? ""] ?? "Working";
  return (
    <div className="pt-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={job.total || 1}
        aria-valuenow={job.done}
        className="h-1.5 overflow-hidden rounded-full bg-[var(--color-whisper)]"
      >
        <div className="h-full rounded-full bg-[var(--color-ink)] transition-[width] duration-300 ease-out" style={{ width: job.total ? `${Math.max(2, share * 100)}%` : "2%" }} />
      </div>
      <p className="pt-1 text-[12px] tabular-nums text-[var(--color-ink-muted)]">{job.total ? `${words}: ${job.done} of ${job.total}` : `${words}…`}</p>
    </div>
  );
}

function count(summary: Record<string, unknown> | null, key: string): number {
  return Number(summary?.[key] ?? 0);
}

function importedText(summary: Record<string, unknown> | null): string {
  const parts = [`${count(summary, "added")} added`];
  if (count(summary, "already_here")) parts.push(`${count(summary, "already_here")} already here`);
  if (count(summary, "other_copy_kept")) parts.push(`${count(summary, "other_copy_kept")} kept as the copy already here`);
  if (count(summary, "review")) parts.push(`${count(summary, "review")} waiting in review`);
  if (count(summary, "errors")) parts.push(`${count(summary, "errors")} failed`);
  return `${parts.join(", ")}; ${count(summary, "marks")} marks and notes.`;
}

/**
 * Settings, Zotero (spec/app/zotero.md): import a Zotero library's PDFs with their annotations and notes from a folder
 * on this library's machine, and export this library's papers with their marks and notes as a zip Zotero imports.
 * Each job runs on the server; this page asks how far it has gone and draws a progress bar.
 */
export function ZoteroSettings() {
  const [state, setState] = useState<ZoteroState | null>(null);
  const [older, setOlder] = useState(false);
  const [folder, setFolder] = useState("");
  const timer = useRef<number | null>(null);

  const refresh = () =>
    api.zotero().then(
      (found) => {
        setState(found);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = found.import.running || found.export.running ? window.setTimeout(refresh, POLL_MS) : null;
      },
      (reason: Error & { status?: number }) => (reason.status && reason.status < 500 ? setOlder(true) : toast(reason.message, "danger")),
    );
  useEffect(() => {
    void refresh();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const begin = (job: Promise<ZoteroJob>) =>
    job.then(
      () => void refresh(),
      (reason: Error) => toast(reason.message, "danger"),
    );
  if (older) return <p className="px-3.5 py-3 text-[13px] leading-snug text-[var(--color-ink-muted)]">This library's paperbank is older than Zotero import and export and has not updated itself. Run paperbank update --restart on its machine.</p>;
  if (!state) return <p className="px-3.5 py-3 text-[13px] text-[var(--color-ink-faint)]">Asking the library…</p>;
  const { import: imported, export: exported } = state;

  return (
    <div className="divide-y divide-[var(--color-line)]">
      <div className="px-3.5 py-2.5">
        <p className="text-[13px] font-medium text-[var(--color-ink)]">Import from Zotero</p>
        <p className="pb-2 text-[12px] leading-snug text-[var(--color-ink-faint)]">
          Every PDF in a Zotero library, filed here with its highlights, comments, drawings and notes. Zotero is only read. The folder is Zotero's data directory on this library's computer.
        </p>
        <div className="flex items-center gap-2">
          <input aria-label="Zotero folder" value={folder} onChange={(event) => setFolder(event.target.value)} placeholder={state.default_folder} className={FIELD} />
          <button type="button" className={BUTTON} disabled={imported.running} onClick={() => begin(api.zoteroImport(folder.trim()))}>
            <FileDown size={15} strokeWidth={1.6} />
            Import
          </button>
        </div>
        {!folder.trim() && !state.default_found ? <p className="pt-1 text-[12px] text-[var(--color-ink-faint)]">No Zotero library in {state.default_folder}; give its folder above.</p> : null}
        {imported.running ? <Progress job={imported} label="Zotero import" /> : null}
        {imported.phase === "done" ? <p className="pt-2 text-[12px] text-[var(--color-ink-muted)]">Imported: {importedText(imported.summary)}</p> : null}
        {imported.phase === "failed" ? <p className="pt-2 text-[12px] text-[var(--color-danger,#c42b1c)]">{imported.error?.missing}</p> : null}
      </div>
      <div className="px-3.5 py-2.5">
        <p className="text-[13px] font-medium text-[var(--color-ink)]">From Mendeley</p>
        <p className="pb-1 text-[12px] leading-snug text-[var(--color-ink-faint)]">Mendeley keeps its library encrypted, so it comes through Zotero, highlights and notes included:</p>
        <ol className="list-decimal pl-5 text-[12px] leading-relaxed text-[var(--color-ink-muted)]">
          <li>Let Mendeley Reference Manager finish syncing.</li>
          <li>In Zotero, choose File, Import…, Mendeley Reference Manager (online import), and sign in.</li>
          <li>Then Import from Zotero above, or give your agent the Mendeley prompt below.</li>
        </ol>
      </div>
      <div className="px-3.5 py-2.5">
        <p className="text-[13px] font-medium text-[var(--color-ink)]">Export to Zotero</p>
        <p className="pb-2 text-[12px] leading-snug text-[var(--color-ink-faint)]">
          Every paper with its marks written into the PDF and its comments as Zotero notes. Unzip it, then in Zotero choose File, Import…, the folder's paperbank.ris, and copy files to Zotero's storage.
        </p>
        <div className="flex items-center gap-1">
          <button type="button" className={BUTTON} disabled={exported.running} onClick={() => begin(api.zoteroExport())}>
            <FileUp size={15} strokeWidth={1.6} />
            Export library
          </button>
          {exported.phase === "done" && !exported.running ? (
            <a href={server("/api/zotero/export.zip")} download="paperbank-for-zotero.zip" className={BUTTON}>
              <Download size={15} strokeWidth={1.6} />
              Download zip
            </a>
          ) : null}
        </div>
        {exported.running ? <Progress job={exported} label="Zotero export" /> : null}
        {exported.phase === "done" && !exported.running ? (
          <p className="pt-2 text-[12px] text-[var(--color-ink-muted)]">
            {count(exported.summary, "papers")} papers, {count(exported.summary, "marks")} marks, {count(exported.summary, "notes")} notes; {(count(exported.summary, "bytes") / 2 ** 20).toFixed(0)} MB.
          </p>
        ) : null}
        {exported.phase === "failed" ? <p className="pt-2 text-[12px] text-[var(--color-danger,#c42b1c)]">{exported.error?.missing}</p> : null}
      </div>
      <AgentPrompts />
    </div>
  );
}
