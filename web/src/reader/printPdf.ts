import { server } from "../api";

/** Prints the paper's own PDF through the browser's print dialog: the PDF is loaded into an offscreen frame and that frame is printed, so the print is the publisher's pages, not the reader's screen. Where a browser cannot print a PDF frame, the PDF opens in a new tab to print from there. */
let frame: HTMLIFrameElement | null = null;

export async function printPdf(paper: string): Promise<void> {
  const bytes = await fetch(server(`/pdf/${paper}`)).then((answer) => answer.blob());
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  if (frame) {
    URL.revokeObjectURL(frame.src);
    frame.remove();
  }
  frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  const printed = frame;
  printed.onload = () => {
    try {
      printed.contentWindow?.focus();
      printed.contentWindow?.print();
    } catch {
      window.open(url, "_blank", "noopener");
    }
  };
  printed.src = url;
  document.body.appendChild(printed);
}
