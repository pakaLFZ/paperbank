import { CloudUpload, HardDriveDownload, Send } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { Paper } from "../api";
import { OTHERS, deviceInSentence, deviceName, kindOf, type Bank } from "../ui/banks";
import { IconButton, MENU_ROW } from "../ui/controls";
import { toast } from "../ui/toast";
import { copiedText, copyPapers } from "./copy";

const icon = (to: Bank) => (kindOf(to) === "ssh" ? <CloudUpload size={15} strokeWidth={1.6} /> : <HardDriveDownload size={15} strokeWidth={1.6} />);

/** On a library row in the desktop app: copy this paper, with its notes, to another device; with several, a menu of them. */
export function CopyButton({ paper }: { paper: Paper }) {
  const [busy, setBusy] = useState(false);
  if (!OTHERS.length) return null;
  const copy = (to: Bank) => {
    setBusy(true);
    copyPapers([paper.id], to, () => undefined).then(
      (copied) => toast(copiedText(copied, to)),
      (reason: Error) => toast(`Not copied: ${reason.message}`),
    ).finally(() => setBusy(false));
  };
  if (OTHERS.length === 1) {
    const to = OTHERS[0];
    return (
      <IconButton label={`Copy to ${deviceInSentence(to)}`} onClick={() => copy(to)} disabled={busy}>
        {icon(to)}
      </IconButton>
    );
  }
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label="Copy to another device" disabled={busy}>
          <Send size={15} strokeWidth={1.6} />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex min-w-[220px] flex-col rounded-[var(--radius-menu)] p-1">
          {OTHERS.map((to) => (
            <Popover.Close key={to.key} asChild>
              <button type="button" className={MENU_ROW} onClick={() => copy(to)}>
                {icon(to)}
                Copy to {deviceName(to)}
              </button>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
