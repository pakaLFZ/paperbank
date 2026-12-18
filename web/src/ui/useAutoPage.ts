import { useEffect, useRef, useState } from "react";

const PAGE = 50;

/**
 * Auto paging for a long list: the first 50 rows are drawn, and 50 more each time a marker after the last drawn row
 * comes within a screen of view. `reset` (a search, say) starts again from the first page. Returns how many rows to draw
 * and the marker's ref.
 */
export function useAutoPage(total: number, reset: unknown) {
  const [shown, setShown] = useState(PAGE);
  const marker = useRef<HTMLDivElement>(null);

  useEffect(() => setShown(PAGE), [reset]);

  useEffect(() => {
    const element = marker.current;
    if (!element || shown >= total) return;
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((each) => each.isIntersecting)) setShown((was) => Math.min(was + PAGE, total));
    }, { rootMargin: "100% 0px" });
    watch.observe(element);
    return () => watch.disconnect();
  }, [shown, total]);

  return { shown: Math.min(shown, total), marker };
}
