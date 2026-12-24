import { BookOpen, Focus, Link2, LocateFixed, MoreHorizontal, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Paper, PaperLink } from "../../api";
import { go, linkClick, readHref } from "../../nav";
import { IconButton, MENU_ROW } from "../../ui/controls";
import type { Graph } from "./graph";
import { PaperPicker } from "./PaperPicker";
import type { LinkEdits } from "./useLinkEdits";

const ITEM = `${MENU_ROW} cursor-default outline-none data-[highlighted]:bg-[var(--color-hover)]`;

/** The selected paper in the pane, laid out as the reader's notes: the paper as the open card with what can be done with it, then what it cites and what cites it. */
export function PaperPanel({ paper, papers, links, graph, placed, alone, joining, edits, onAlone, onJoining, onGo, onPoint, onClose }: {
  paper: Paper;
  papers: Map<string, Paper>;
  links: PaperLink[];
  graph: Graph;
  placed: boolean;
  alone: boolean;
  joining: boolean;
  edits: LinkEdits;
  onAlone: (alone: boolean) => void;
  onJoining: (joining: boolean) => void;
  onGo: (paper: string) => void;
  onPoint: (paper: string | null) => void;
  onClose: () => void;
}) {
  const newest = (a: PaperLink, b: PaperLink, end: "from" | "to") => (papers.get(b[end])?.year ?? 0) - (papers.get(a[end])?.year ?? 0);
  const cites = links.filter((link) => link.from === paper.id && papers.has(link.to)).sort((a, b) => newest(a, b, "to"));
  const citedBy = links.filter((link) => link.to === paper.id && papers.has(link.from)).sort((a, b) => newest(a, b, "from"));
  const href = readHref(paper.id);
  const others = useMemo(() => new Map([...papers].filter(([id]) => id !== paper.id)), [papers, paper.id]);
  const cards = (title: string, list: PaperLink[], end: "from" | "to") =>
    list.length ? (
      <section aria-label={title} onPointerLeave={() => onPoint(null)}>
        <h3 className="px-1 pb-2 pt-2.5 text-[12px] font-medium text-[var(--color-ink-faint)]">{title}</h3>
        {list.map((link) => (
          <LinkCard key={`${link.from}${link.to}`} link={link} other={papers.get(link[end])!} graph={graph} edits={edits} onGo={onGo} onPoint={onPoint} />
        ))}
      </section>
    ) : null;
  return (
    <div className="flex flex-col">
      <article aria-label="Selected paper" className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--card-lift)]">
        <h2 className="font-[family-name:var(--font-read)] text-[15px] leading-[1.45]">
          <a href={href} onClick={(event) => linkClick(event, href)} className="hover:underline hover:underline-offset-[3px]">
            {paper.title}
          </a>
        </h2>
        <footer className="mt-2 flex items-center gap-0.5 text-[12px] text-[var(--color-ink-faint)]">
          <Tone graph={graph} paper={paper.id} />
          <span className="ml-1.5 min-w-0 flex-1 truncate">{paper.label}</span>
          <IconButton label="Open" className="size-7" onClick={() => go(href)}>
            <BookOpen size={15} strokeWidth={1.6} />
          </IconButton>
          <IconButton label="Link to…" className="size-7" active={joining} onClick={() => onJoining(!joining)}>
            <Link2 size={15} strokeWidth={1.6} />
          </IconButton>
          <IconButton label="Only its links" className="size-7" active={alone} onClick={() => onAlone(!alone)}>
            <Focus size={15} strokeWidth={1.6} />
          </IconButton>
          {placed ? (
            <IconButton label="Let it move" className="size-7" onClick={() => edits.free([paper.id])}>
              <LocateFixed size={15} strokeWidth={1.6} />
            </IconButton>
          ) : null}
          <IconButton label="Close" keys="Esc" className="size-7" onClick={onClose}>
            <X size={15} strokeWidth={1.6} />
          </IconButton>
        </footer>
        {joining ? (
          <div className="mt-2 rounded-[var(--radius-control)] bg-[var(--color-whisper)]">
            <PaperPicker
              autoFocus
              papers={others}
              label="Link to a paper"
              placeholder="Link to a paper"
              onPoint={onPoint}
              onEscape={() => onJoining(false)}
              onPick={(other) => {
                onJoining(false);
                edits.join(paper.id, other);
              }}
            />
          </div>
        ) : null}
      </article>
      {cards("Cites", cites, "to")}
      {cards("Cited by", citedBy, "from")}
      {cites.length || citedBy.length ? null : <p className="px-2 py-6 text-center text-[13px] text-[var(--color-ink-faint)]">No paper here cites it, and it cites none of them. Link to… joins it by hand.</p>}
    </div>
  );
}

/** The colour a paper has on the map; a ring for a link made by hand. */
function Tone({ graph, paper, hollow }: { graph: Graph; paper: string; hollow?: boolean }) {
  const group = graph.byId.get(paper)?.group ?? -1;
  const ink = `var(--tone-${group < 0 ? 0 : graph.groups[group].tone})`;
  return <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={hollow ? { boxShadow: `inset 0 0 0 1.5px ${ink}` } : { background: ink }} />;
}

/** A linked paper as a compact card, as the reader's notes pane sets a note: its title, why it is linked when someone said so, and who wrote it. */
function LinkCard({ link, other, graph, edits, onGo, onPoint }: {
  link: PaperLink;
  other: Paper;
  graph: Graph;
  edits: LinkEdits;
  onGo: (paper: string) => void;
  onPoint: (paper: string | null) => void;
}) {
  const [writing, setWriting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (writing) field.current?.select();
  }, [writing]);
  const done = (keep: boolean) => {
    if (keep && writing) edits.label(link, field.current?.value ?? "");
    setWriting(false);
  };
  return (
    <article
      className="group relative mb-2 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--card-lift)] transition-[box-shadow,transform] duration-200 [transition-timing-function:var(--ease)] focus-within:shadow-[0_0_0_2px_var(--color-ink)] hover:-translate-y-px hover:shadow-[var(--glass-lift)] motion-reduce:transform-none"
      onPointerEnter={() => onPoint(other.id)}
    >
      <button type="button" className="flex w-full cursor-pointer flex-col gap-1.5 rounded-[inherit] p-3 text-left outline-none" onClick={() => onGo(other.id)} onFocus={() => onPoint(other.id)} onBlur={() => onPoint(null)}>
        <span className="line-clamp-3 font-[family-name:var(--font-read)] text-[14px] leading-[1.45]">{other.title}</span>
        {link.label && !writing ? <span className="text-[13px] text-[var(--color-ink-muted)]">{link.label}</span> : null}
        <span className="flex w-full items-center gap-1.5 pr-7 text-[12px] text-[var(--color-ink-faint)]">
          <Tone graph={graph} paper={other.id} hollow={link.by === "hand"} />
          <span className="truncate">{other.label}</span>
        </span>
      </button>
      {writing ? (
        <input
          ref={field}
          autoFocus
          defaultValue={link.label}
          aria-label="Why they are linked"
          placeholder="Why they are linked"
          className="mx-3 mb-3 h-8 w-[calc(100%-24px)] rounded-[var(--radius-control)] bg-[var(--color-whisper)] px-2.5 text-[13px] outline-none"
          onBlur={() => done(true)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            event.stopPropagation();
            done(event.key === "Enter");
          }}
        />
      ) : null}
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger aria-label={`Actions for the link with ${other.title}`} className="absolute bottom-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-muted)] opacity-0 hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)] focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100">
          <MoreHorizontal size={15} strokeWidth={1.8} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8} onCloseAutoFocus={(event) => event.preventDefault()} className="glass z-50 flex min-w-[190px] flex-col rounded-[var(--radius-menu)] p-1 outline-none">
            {link.page ? (
              <DropdownMenu.Item className={ITEM} onSelect={() => go(readHref(link.from, link.page))}>
                Show in the paper
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item className={ITEM} onSelect={() => setWriting(true)}>
              {link.label ? "Change the label" : "Add a label"}
            </DropdownMenu.Item>
            <DropdownMenu.Item className={ITEM} onSelect={() => edits.cut(link)}>
              Remove link
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </article>
  );
}
