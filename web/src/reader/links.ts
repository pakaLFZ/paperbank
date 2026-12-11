/** The PDF link under a point. Links take no pointer events (styles.css), so they are found by where they lie on the page under the pointer. */
export function linkAt(target: EventTarget | null, x: number, y: number): HTMLAnchorElement | null {
  const page = (target as HTMLElement | null)?.closest?.<HTMLElement>(".page");
  if (!page) return null;
  for (const link of page.querySelectorAll<HTMLAnchorElement>(".annotationLayer .linkAnnotation > a")) {
    const rect = link.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return link;
  }
  return null;
}

export function isInternal(link: HTMLAnchorElement): boolean {
  return (link.getAttribute("href") ?? "").startsWith("#");
}
