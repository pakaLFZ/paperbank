import { useEffect, useRef, useState } from "react";
import type { Host } from "./PageLayer";
import { openViewer, pageDiv, setSpread, type Viewer } from "./viewer";

const MAX_FIT = 1.6;

/** The page as wide as the space allows, but never past MAX_FIT: a wide screen keeps a readable line. */
export function fit(made: Viewer): void {
  made.viewer.currentScaleValue = "page-width";
  if (made.viewer.currentScale > MAX_FIT) made.viewer.currentScale = MAX_FIT;
}

/** The pdf.js viewer in a container, and one pair of paperbank layers kept attached to every rendered page. */
export function useViewer(container: React.RefObject<HTMLDivElement | null>, paper: string, two: boolean) {
  const [view, setView] = useState<Viewer | null>(null);
  const [hosts, setHosts] = useState<Map<number, Host>>(new Map());
  const [current, setCurrent] = useState(1);
  const [scale, setScale] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const hostsRef = useRef(new Map<number, Host>());
  const autoFit = useRef(true);
  const twoRef = useRef(two);
  twoRef.current = two;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let alive = true;
    let opened: Viewer | null = null;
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
        setSpread(made.viewer, twoRef.current);
        made.bus.on("pagerendered", attach);
        made.bus.on("textlayerrendered", attach);
        made.bus.on("annotationlayerrendered", attach);
        made.bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => setCurrent(pageNumber));
        made.bus.on("scalechanging", ({ scale: next }: { scale: number }) => setScale(next));
        made.bus.on("pagesinit", () => fit(made));
        setView(made);
      },
      (reason: Error) => setError(reason.message),
    );
    return () => {
      alive = false;
      opened?.destroy();
      hostsRef.current = new Map();
    };
  }, [container, paper]);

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

  return { view, hosts, current, scale, error, zoomed, refit };
}
