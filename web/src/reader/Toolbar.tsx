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

/** The tools, in the reader's top-right row, and the marker colour they draw with. Select has no button: it is the plain cursor, which a second click on the chosen tool, Escape or V brings back. */
export function Toolbar({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { color, swatches, choose } = useColors();
  const [open, setOpen] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]"
    >
      {TOOLS.filter(({ tool: each }) => each !== "cursor").map(({ tool: each, label, key, Icon }) => (
        <IconButton key={each} label={label} keys={key} active={tool === each} onClick={() => onTool(each)}>
          <Icon size={16} strokeWidth={1.7} />
        </IconButton>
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
    </div>
  );
}
