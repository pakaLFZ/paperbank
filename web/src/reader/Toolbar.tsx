import clsx from "clsx";
import { AArrowDown, AArrowUp, Eraser, Highlighter, MessageSquarePlus, MousePointer2, PenLine, SquareMousePointer, Type, Underline } from "lucide-react";
import { Fragment } from "react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { ColorDots, colorName } from "../notes/ColorDots";
import { useColors } from "../notes/colors";
import { IconButton } from "../ui/controls";
import { Tip } from "../ui/Tip";

export type Tool = "cursor" | "highlight" | "underline" | "pen" | "eraser" | "region" | "text" | "note";

export const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof MousePointer2 }[] = [
  { tool: "cursor", label: "Select", key: "V", Icon: MousePointer2 },
  { tool: "highlight", label: "Highlight", key: "H", Icon: Highlighter },
  { tool: "underline", label: "Underline", key: "U", Icon: Underline },
  { tool: "pen", label: "Draw", key: "P", Icon: PenLine },
  { tool: "eraser", label: "Erase", key: "E", Icon: Eraser },
  { tool: "text", label: "Write on the page", key: "T", Icon: Type },
  { tool: "note", label: "Pin a comment", key: "N", Icon: MessageSquarePlus },
  { tool: "region", label: "Mark an area", key: "R", Icon: SquareMousePointer },
];

/** The tools, in the reader's top-right row, and the marker colour they draw with; behind a line, "Mark an area", the one that writes to the agent. Select, the plain cursor, stands first and is on when nothing else is; a second click on the chosen tool, Escape or V brings it back. With "Write on the page" chosen, two more buttons slide out beside it: smaller and larger words. */
export function Toolbar({ tool, onTool, onTextSize }: { tool: Tool; onTool: (tool: Tool) => void; onTextSize: (step: number) => void }) {
  const { color, swatches, choose } = useColors();
  const [open, setOpen] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]"
    >
      {TOOLS.filter(({ tool: each }) => each !== "region").map((each) => (
        <Fragment key={each.tool}>
          <ToolButton of={each} chosen={tool} onTool={onTool} />
          {each.tool === "text" ? <TextSizes open={tool === "text"} onStep={onTextSize} /> : null}
        </Fragment>
      ))}
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Tip label={`Colour: ${colorName(color)}`}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={`Colour: ${colorName(color)}`}
              className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-[var(--color-hover)]"
            >
              <span className="block size-[18px] rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" style={{ background: color }} />
            </button>
          </Popover.Trigger>
        </Tip>
        <Popover.Portal>
          <Popover.Content side="bottom" align="end" sideOffset={6} className="glass z-50 rounded-[var(--radius-menu)] p-2">
            <ColorDots
              swatches={swatches}
              value={color}
              onPick={(next) => {
                choose(next);
                setOpen(false);
              }}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <span aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-[var(--color-line)]" />
      <ToolButton of={TOOLS.find((each) => each.tool === "region")!} chosen={tool} onTool={onTool} />
    </div>
  );
}

function ToolButton({ of: { tool, label, key, Icon }, chosen, onTool }: { of: (typeof TOOLS)[number]; chosen: Tool; onTool: (tool: Tool) => void }) {
  return (
    <IconButton label={label} keys={key} active={chosen === tool} onClick={() => onTool(tool)} className="aria-pressed:bg-[var(--color-chosen)] aria-pressed:text-[var(--color-chosen-ink)] aria-pressed:hover:bg-[var(--color-chosen-hover)]">
      <Icon size={16} strokeWidth={1.6} />
    </IconButton>
  );
}

/* Smaller and larger words, beside "Write on the page" while it is chosen; they slide out and back in. A press keeps the
   focus where it is, so the box being written stays open. They act on the box being written, or on the selected words,
   and set the size of the next box. */
function TextSizes({ open, onStep }: { open: boolean; onStep: (step: number) => void }) {
  const keep = (event: React.MouseEvent) => event.preventDefault();
  return (
    <span
      aria-hidden={!open}
      className={clsx(
        "inline-flex shrink-0 items-center overflow-hidden transition-[max-width,opacity] duration-200 [transition-timing-function:var(--ease)]",
        open ? "max-w-[72px] opacity-100" : "pointer-events-none max-w-0 opacity-0",
      )}
    >
      <IconButton label="Smaller words" keys="Ctrl [" tabIndex={open ? 0 : -1} onMouseDown={keep} onClick={() => onStep(-1)}>
        <AArrowDown size={16} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Larger words" keys="Ctrl ]" tabIndex={open ? 0 : -1} onMouseDown={keep} onClick={() => onStep(1)}>
        <AArrowUp size={16} strokeWidth={1.7} />
      </IconButton>
    </span>
  );
}
