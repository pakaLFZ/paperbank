import { CloudUpload, HardDriveDownload } from "lucide-react";
import { useState } from "react";
import type { Paper } from "../api";
import { OTHER, deviceInSentence } from "../ui/banks";
import { IconButton } from "../ui/controls";
import { toast } from "../ui/toast";
import { copiedText, copyPapers } from "./copy";

/** On a library row in the desktop app: copy this paper, with its notes, to the other bank (Cloud or Local). */
export function CopyButton({ paper }: { paper: Paper }) {
  const [busy, setBusy] = useState(false);
  if (!OTHER) return null;
  const to = OTHER;
  const copy = () => {
    setBusy(true);
    copyPapers([paper.id], to, () => undefined).then(
      (copied) => toast(copiedText(copied, to)),
      (reason: Error) => toast(`Not copied: ${reason.message}`),
    ).finally(() => setBusy(false));
  };
  return (
    <IconButton label={`Copy to ${deviceInSentence(to)}`} onClick={copy} disabled={busy}>
      {to.key === "cloud" ? <CloudUpload size={15} strokeWidth={1.6} /> : <HardDriveDownload size={15} strokeWidth={1.6} />}
    </IconButton>
  );
}
