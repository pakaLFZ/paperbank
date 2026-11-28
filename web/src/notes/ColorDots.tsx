import clsx from "clsx";
import { Plus } from "lucide-react";
import { useRef } from "react";
import { Tip } from "../ui/Tip";

const NAMES: Record<string, string> = {
  "#f5d90a": "Yellow",
  "#ff9f43": "Orange",
  "#ff5a7a": "Pink",
  "#b48cff": "Violet",
  "#4ba3ff": "Blue",
  "#3ccf8e": "Green",
  "#9a9a9a": "Grey",
};

export function colorName(color: string): string {
  return NAMES[color.toLowerCase()] ?? color;
}

/** A row of colour dots; the chosen one wears a ring. The last button opens the system colour picker. */
export function ColorDots({ swatches, value, onPick, size = 18, picker = true }: {
  swatches: string[];
  value?: string | null;
  onPick: (color: string) => void;
  size?: number;
  picker?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-1">
      {swatches.map((color) => (
        <Tip key={color} label={colorName(color)}>
          <button
            type="button"
            aria-label={colorName(color)}
            aria-pressed={value?.toLowerCase() === color.toLowerCase()}
            onClick={() => onPick(color)}
            className="inline-flex items-center justify-center rounded-full p-[3px] transition-transform duration-150 hover:scale-110"
          >
            <span
              className={clsx(
                "block rounded-full transition-shadow",
                value?.toLowerCase() === color.toLowerCase() && "shadow-[0_0_0_2px_var(--color-surface),0_0_0_3.5px_var(--color-ink)]",
              )}
              style={{ width: size, height: size, background: color }}
            />
          </button>
        </Tip>
      ))}
      {picker ? (
        <Tip label="Other colour">
          <button
            type="button"
            aria-label="Other colour"
            onClick={() => input.current?.click()}
            className="relative inline-flex items-center justify-center rounded-full p-[3px] text-[var(--color-ink-faint)] hover:text-[var(--color-ink)]"
          >
            <span
              className="flex items-center justify-center rounded-full border border-dashed border-current"
              style={{ width: size, height: size }}
            >
              <Plus size={size * 0.6} strokeWidth={2} />
            </span>
            <input
              ref={input}
              type="color"
              tabIndex={-1}
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-0"
              onChange={(event) => onPick(event.target.value)}
            />
          </button>
        </Tip>
      ) : null}
    </div>
  );
}
