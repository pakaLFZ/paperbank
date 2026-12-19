import { AppWindow, BookOpen, Download, Ellipsis, Eye, EyeOff, FileDown, FileText, Gauge, Moon, Printer, Search, Settings, Sun } from "lucide-react";
import { DESKTOP } from "../api";
import { newWindow } from "../ui/desktop";
import { Popover } from "radix-ui";
import { server } from "../api";
import { linkClick } from "../nav";
import { CiteButton } from "../ui/CiteButton";
import { IconButton, Kbd, MENU_ROW, useTheme } from "../ui/controls";
import { printPdf } from "./printPdf";

/** The three-dot menu of the reader's top-right row (spec/reader/panels.md): everything that is not a tool, one row each, its icon beside its words. */
export function MoreMenu({ paper, marksShown, onMarks, two, onTwo, onFind, onExportPdf, onExportMarkdown, onBench }: {
  paper: string;
  marksShown: boolean;
  onMarks: () => void;
  two: boolean;
  onTwo: () => void;
  onFind: () => void;
  onExportPdf: () => void;
  onExportMarkdown: () => void;
  onBench: () => void;
}) {
  const [dark, toggleTheme] = useTheme();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label="More">
          <Ellipsis size={16} strokeWidth={1.8} />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex min-w-[232px] flex-col rounded-[var(--radius-menu)] p-1">
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onMarks}>
              {marksShown ? <EyeOff size={15} strokeWidth={1.6} /> : <Eye size={15} strokeWidth={1.6} />}
              {marksShown ? "Hide marks" : "Show marks"}
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onTwo}>
              <BookOpen size={15} strokeWidth={1.6} />
              {two ? "One page" : "Two pages"}
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onFind}>
              <Search size={15} strokeWidth={1.6} />
              <span className="flex-1">Find in this paper</span>
              <Kbd>Ctrl F</Kbd>
            </button>
          </Popover.Close>
          {DESKTOP ? (
            <Popover.Close asChild>
              <button type="button" className={MENU_ROW} onClick={() => newWindow(window.location.pathname + window.location.search)}>
                <AppWindow size={15} strokeWidth={1.6} />
                Open in new window
              </button>
            </Popover.Close>
          ) : null}
          <CiteButton paper={paper} row />
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onExportPdf}>
              <FileDown size={15} strokeWidth={1.6} />
              Download PDF with my marks
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onExportMarkdown}>
              <FileText size={15} strokeWidth={1.6} />
              Download notes as Markdown
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <a href={server(`/pdf/${paper}`)} download className={MENU_ROW}>
              <Download size={15} strokeWidth={1.6} />
              Download original PDF
            </a>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={() => void printPdf(paper)}>
              <Printer size={15} strokeWidth={1.6} />
              Print
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={onBench}>
              <Gauge size={15} strokeWidth={1.6} />
              Measure zoom
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <a href="/settings" onClick={(event) => linkClick(event, "/settings")} className={MENU_ROW}>
              <Settings size={15} strokeWidth={1.6} />
              Settings
            </a>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={MENU_ROW} onClick={toggleTheme}>
              {dark ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />}
              {dark ? "Light theme" : "Dark theme"}
            </button>
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
