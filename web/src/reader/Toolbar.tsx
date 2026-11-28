import { Eraser, Highlighter, MessageSquarePlus, MousePointer2, PenLine, SquareDashed, Type, Underline } from "lucide-react";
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
  { tool: "region", label: "Mark an area", key: "R", Icon: SquareDashed },
  { tool: "text", label: "Write on the page", key: "T", Icon: Type },
  { tool: "note", label: "Pin a comment", key: "N", Icon: MessageSquarePlus },
];

/** The tools, floating at the foot of the page, and the marker colour they draw with. */
export function Toolbar({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { color, swatches, choose } = useColors();
  const [open, setOpen] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="glass fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-[var(--radius-menu)] p-1"
    >
      {TOOLS.map(({ tool: each, label, key, Icon }) => (
        <IconButton key={each} label={label} keys={key} tipSide="top" active={tool === each} onClick={() => onTool(each)}>
          <Icon size={16} strokeWidth={1.7} />
        </IconButton>
      ))}
      <span className="mx-1 h-5 w-px bg-[var(--color-line)]" aria-hidden />
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Tip label={`Colour: ${colorName(color)}`} side="top">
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
          <Popover.Content side="top" sideOffset={10} className="glass z-50 rounded-[var(--radius-menu)] p-2">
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
    </div>
  );
}
