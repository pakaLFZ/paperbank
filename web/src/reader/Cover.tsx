import { useEffect, useRef, useState } from "react";
import { tuning } from "../settings/registry";
import { pictureUrl } from "./viewer";

const CSS_PER_POINT = 4 / 3;
const PICTURE_PER_POINT = 2;
const PICTURE_MAX_WIDTH = 2000;

/** The picture of the page a paper opens on, standing where pdf.js will put that page, from the moment the reader opens until two frames after pdf.js has laid the pages out (by then each page shows its own picture). */
export function Cover({ paper, page, two, ready, scroller }: { paper: string; page: number; two: boolean; ready: boolean; scroller: React.RefObject<HTMLDivElement | null> }) {
  const image = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setGone(true))));
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  const place = () => {
    const picture = image.current;
    const view = scroller.current;
    if (!picture || !view) return;
    const room = two ? view.clientWidth / 2 : view.clientWidth;
    const points = picture.naturalWidth < PICTURE_MAX_WIDTH ? picture.naturalWidth / PICTURE_PER_POINT : null;
    const width = points ? Math.min(room, points * CSS_PER_POINT * tuning.zoom.maxFit) : room;
    const left = two ? view.clientWidth / 2 - width : (view.clientWidth - width) / 2;
    setBox({ left, width });
  };

  if (gone) return null;
  return (
    <img
      ref={image}
      src={pictureUrl(paper, page)}
      alt=""
      onLoad={place}
      className="pb-cover"
      style={box ? { left: box.left, width: box.width } : { opacity: 0 }}
    />
  );
}
