import { ArrowLeft, ArrowUpRight, CalendarRange, PanelRight, Scan, SlidersHorizontal } from "lucide-react";
import { type Ref } from "react";
import type { Paper } from "../../api";
import { go, topicsHref } from "../../nav";
import { IconButton } from "../../ui/controls";
import type { Options } from "./options";
import { PaperPicker } from "./PaperPicker";

/** The top row of the Links page, laid out as the reader's: the way back, the title and Options (the left pane) at the left, the tools at the right, the right pane's button in the corner. It is never covered, and nothing in it moves when a pane opens. */
export function LinksBar({ papers, options, left, right, findRef, onOptions, onLeft, onRight, onFit, onFind, onPoint }: {
  papers: Map<string, Paper>;
  options: Options;
  left: boolean;
  right: boolean;
  findRef: Ref<HTMLInputElement>;
  onOptions: (options: Options) => void;
  onLeft: () => void;
  onRight: () => void;
  onFit: () => void;
  onFind: (paper: string) => void;
  onPoint: (paper: string | null) => void;
}) {
  return (
    <header
      data-tauri-drag-region
      className="matte relative z-30 flex h-10 shrink-0 select-none items-center gap-1 pl-[calc(8px+var(--pb-caption-left,0px))] pr-[calc(8px+var(--pb-caption-right,0px))]"
    >
      <IconButton label="Topics" onClick={() => (window.history.length > 1 ? window.history.back() : go(topicsHref("map")))}>
        <ArrowLeft size={16} strokeWidth={1.7} />
      </IconButton>
      <h1 data-tauri-drag-region className="ml-1 mr-1 cursor-default text-[13px] font-medium max-sm:hidden">
        Links
      </h1>
      <IconButton label={left ? "Hide options" : "Options"} active={left} aria-expanded={left} onClick={onLeft}>
        <SlidersHorizontal size={16} strokeWidth={1.6} />
      </IconButton>
      <div data-tauri-drag-region className="min-w-0 flex-1 self-stretch" />
      <div className="mr-1 flex min-w-0 max-w-[280px] flex-[4] rounded-[var(--radius-control)] bg-[var(--color-whisper)] focus-within:bg-[var(--color-hover)]">
        <PaperPicker floating fieldRef={findRef} papers={papers} label="Find a paper" placeholder="Find a paper" onPoint={onPoint} onPick={onFind} />
      </div>
      <IconButton label="Arrows" active={options.arrows} onClick={() => onOptions({ ...options, arrows: !options.arrows })}>
        <ArrowUpRight size={16} strokeWidth={1.6} />
      </IconButton>
      <IconButton label="Order by year" active={options.byYear} onClick={() => onOptions({ ...options, byYear: !options.byYear })}>
        <CalendarRange size={16} strokeWidth={1.6} />
      </IconButton>
      <IconButton label="Fit to view" keys="0" onClick={onFit}>
        <Scan size={16} strokeWidth={1.6} />
      </IconButton>
      <IconButton label={right ? "Hide papers" : "Papers not in your library"} aria-expanded={right} onClick={onRight}>
        <PanelRight size={16} strokeWidth={1.6} />
      </IconButton>
    </header>
  );
}
