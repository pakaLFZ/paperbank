import { useEffect, useRef, useState } from "react";
import type { Host } from "./PageLayer";
import { onBack, onReturn } from "../ui/banks";
import { forget, openViewer, pageDiv, setSpread, type Viewer } from "./viewer";
import { shiftColumn } from "./zoom";
import { tuning } from "../settings/registry";

/** The page as wide as the space allows, but never past tuning.zoom.maxFit: a wide screen keeps a readable line. */
export function fit(made: Viewer): void {
  shiftColumn(made.viewer.viewer as HTMLElement, 0);
  made.viewer.currentScaleValue = "page-width";
  if (made.viewer.currentScale > tuning.zoom.maxFit) made.viewer.currentScale = tuning.zoom.maxFit;
}

/** The pdf.js viewer in a container, and one pair of paperbank layers kept attached to every rendered page. */
export function useViewer(container: React.RefObject<HTMLDivElement | null>, paper: string, two: boolean) {
  const [view, setView] = useState<Viewer | null>(null);
  const [hosts, setHosts] = useState<Map<number, Host>>(new Map());
  const [current, setCurrent] = useState(1);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opens, setOpens] = useState(0);
  const hostsRef = useRef(new Map<number, Host>());
  const autoFit = useRef(true);
  const twoRef = useRef(two);
  twoRef.current = two;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let alive = true;
    let opened: Viewer | null = null;
    let whole = false;
    /* pdf.js empties a page before it draws it again (after a zoom, or when the page comes back into its cache). The layers are put back in the same turn, before the browser paints, so the marks and the drawing surface never leave the screen. */
    const kept = new MutationObserver((records) => {
      for (const record of records) {
        const div = record.target as HTMLElement;
        const host = hostsRef.current.get(Number(div.dataset.pageNumber));
        if (host && (!div.contains(host.over) || !div.contains(host.under))) attach({ pageNumber: Number(div.dataset.pageNumber) });
      }
    });
    const attach = ({ pageNumber }: { pageNumber: number }) => {
      const div = pageDiv(element, pageNumber);
      if (!div) return;
      let host = hostsRef.current.get(pageNumber);
      const fresh = !host;
      if (!host) {
        const under = document.createElement("div");
        under.className = "pb-marks";
        const over = document.createElement("div");
        over.className = "pb-draw";
        over.style.pointerEvents = "none";
        over.style.containerType = "size";
        host = { under, over };
        hostsRef.current.set(pageNumber, host);
        kept.observe(div, { childList: true });
      }
      const text = div.querySelector(":scope > .textLayer");
      if (text) {
        if (host.under.nextSibling !== text) div.insertBefore(host.under, text);
      } else if (!div.contains(host.under)) {
        div.append(host.under);
      }
      if (div.lastElementChild !== host.over) div.append(host.over);
      if (fresh) setHosts(new Map(hostsRef.current));
    };
    openViewer(element, paper).then(
      (made) => {
        if (!alive) {
          made.destroy();
          return;
        }
        opened = made;
        made.pdf.getDownloadInfo().then(() => (whole = true), () => undefined);
        setSpread(made.viewer, twoRef.current);
        made.bus.on("pagerendered", attach);
        made.bus.on("textlayerrendered", attach);
        made.bus.on("annotationlayerrendered", attach);
        made.bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => setCurrent(pageNumber));
        made.bus.on("pagesinit", () => {
          fit(made);
          setReady(true);
        });
        setView(made);
      },
      (reason: Error) => setError(reason.message),
    );
    const stopWaiting = onReturn(() => {
      if (!opened || whole) return;
      forget(paper);
      setOpens((count) => count + 1);
    });
    return () => {
      alive = false;
      stopWaiting();
      kept.disconnect();
      opened?.destroy();
      hostsRef.current = new Map();
      setReady(false);
    };
  }, [container, paper, opens]);

  useEffect(() => {
    if (!error) return;
    return onBack(() => {
      setError(null);
      setOpens((count) => count + 1);
    });
  }, [error]);

  useEffect(() => {
    if (!view) return;
    setSpread(view.viewer, two);
    if (autoFit.current && view.viewer.pagesCount) fit(view);
  }, [view, two]);

  useEffect(() => {
    const element = container.current;
    if (!element || !view) return;
    let timer: number | undefined;
    const watch = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (autoFit.current) fit(view);
      }, 120);
    });
    watch.observe(element);
    return () => {
      watch.disconnect();
      window.clearTimeout(timer);
    };
  }, [container, view]);

  const zoomed = () => {
    autoFit.current = false;
  };
  const refit = () => {
    autoFit.current = true;
    if (view) fit(view);
  };

  const fitting = () => autoFit.current;

  return { view, hosts, current, ready, error, zoomed, refit, fitting };
}
