import { Check, Quote } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { Citation } from "../api";
import { citation as cited, citationNow, prefetchCitation } from "./citations";
import { IconButton, MENU_ROW } from "./controls";

type Format = { key: keyof Pick<Citation, "text" | "bibtex" | "ris">; label: string };

const FORMATS: Format[] = [
  { key: "text", label: "Copy reference" },
  { key: "bibtex", label: "Copy BibTeX" },
  { key: "ris", label: "Copy RIS" },
];

/** The paper's citation, from its stored record: the formatted reference in the style chosen in Settings, each format copied with one click. Pointing at the button fetches it, so the menu opens filled. As a `row` it is a line of a menu, and its own menu opens beside that one. */
export function CiteButton({ paper, onOpenChange, tipSide, row }: {
  paper: string;
  onOpenChange?: (open: boolean) => void;
  tipSide?: "top" | "bottom" | "left" | "right";
  row?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [citation, setCitation] = useState<Citation | null>(() => citationNow(paper));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
    if (next && !citation) cited(paper).then(setCitation, (reason: Error) => setError(reason.message));
  };

  const copy = (format: Format) => {
    const text = citation?.[format.key];
    if (!text) return;
    void navigator.clipboard.writeText(text.trim()).then(() => {
      setCopied(format.key);
      window.setTimeout(() => setCopied(null), 1200);
    });
  };

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        {row ? (
          <button type="button" className={MENU_ROW} onPointerEnter={() => prefetchCitation(paper)} onFocus={() => prefetchCitation(paper)}>
            <Quote size={15} strokeWidth={1.6} />
            Cite
          </button>
        ) : (
          <IconButton label="Cite" tipSide={tipSide} onPointerEnter={() => prefetchCitation(paper)} onFocus={() => prefetchCitation(paper)}>
            <Quote size={15} strokeWidth={1.6} />
          </IconButton>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={row ? "left" : "bottom"}
          align={row ? "start" : "end"}
          sideOffset={row ? 10 : 6}
          className="glass z-50 flex w-[min(420px,calc(100vw-32px))] flex-col gap-1 rounded-[var(--radius-menu)] p-1"
        >
          {error ? <p className="px-2.5 py-2 text-[13px] text-[var(--color-danger)]">{error}</p> : null}
          {!citation && !error ? <p className="px-2.5 py-2 text-[13px] text-[var(--color-ink-faint)]">Loading</p> : null}
          {citation?.text ? (
            <p className="select-text px-2.5 py-2 font-[family-name:var(--font-read)] text-[14px] leading-relaxed text-[var(--color-ink)]">
              {citation.text}
            </p>
          ) : null}
          {citation
            ? FORMATS.filter((format) => citation[format.key]).map((format) => (
                <button
                  key={format.key}
                  type="button"
                  onClick={() => copy(format)}
                  className="flex h-8 items-center justify-between rounded-[var(--radius-control)] px-2.5 text-left text-[13px] hover:bg-[var(--color-hover)]"
                >
                  {format.label}
                  {copied === format.key ? <Check size={14} strokeWidth={1.8} className="text-[var(--color-ink-muted)]" /> : null}
                </button>
              ))
            : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
