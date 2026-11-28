import { Check, Copy, MessageSquareText, Underline } from "lucide-react";
import { useState } from "react";
import { ColorDots } from "../notes/ColorDots";
import { useColors } from "../notes/colors";
import { IconButton } from "../ui/controls";

/** Over selected words: mark them in a colour, underline them, comment on them, or copy them with their reference. */
export function SelectionBar({ at, onMark, onComment, onCopy }: {
  at: { x: number; y: number; below: boolean };
  onMark: (kind: "highlight" | "underline", color: string) => void;
  onComment: (color: string) => void;
  onCopy: () => Promise<void>;
}) {
  const { color, swatches, choose } = useColors();
  const [copied, setCopied] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Selection"
      onMouseDown={(event) => event.preventDefault()}
      className="glass fixed z-40 flex items-center gap-0.5 rounded-[var(--radius-menu)] p-1 animate-[rise_160ms_var(--ease)]"
      style={{ left: at.x, top: at.y, transform: `translate(-50%, ${at.below ? "10px" : "calc(-100% - 10px)"})` }}
    >
      <ColorDots
        swatches={swatches.slice(0, 5)}
        value={color}
        size={16}
        picker={false}
        onPick={(next) => {
          choose(next);
          onMark("highlight", next);
        }}
      />
      <span className="mx-1 h-5 w-px bg-[var(--color-line)]" aria-hidden />
      <IconButton label="Underline" keys="U" onClick={() => onMark("underline", color)}>
        <Underline size={15} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Comment" keys="C" onClick={() => onComment(color)}>
        <MessageSquareText size={15} strokeWidth={1.7} />
      </IconButton>
      <IconButton
        label={copied ? "Copied" : "Copy with reference"}
        onClick={() =>
          void onCopy().then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1100);
          })
        }
      >
        {copied ? <Check size={15} strokeWidth={1.8} /> : <Copy size={15} strokeWidth={1.6} />}
      </IconButton>
    </div>
  );
}
