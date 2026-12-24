import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { box, type MapNode } from "./mapLayout";

const START_PX = 5;
const REACH_PX = 6;

export type Camera = { x: number; y: number; k: number };
export type Drag = { node: MapNode; x: number; y: number; target: MapNode | null };

/** Dragging a folder or a paper of the map onto a folder, or onto Library. A press that hardly moves stays a click; Escape lets go. The wheel still pans, so a folder out of sight can be brought in. */
export function useNodeDrag({ frame, camera, nodes, canDrop, onDrop }: {
  frame: RefObject<HTMLDivElement | null>;
  camera: Camera;
  nodes: MapNode[];
  canDrop: (node: MapNode, target: MapNode) => boolean;
  onDrop: (node: MapNode, target: MapNode) => void;
}) {
  const pressed = useRef<{ node: MapNode; x: number; y: number } | null>(null);
  const dropped = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);

  const under = (node: MapNode, clientX: number, clientY: number): MapNode | null => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = (clientX - rect.left - camera.x) / camera.k;
    const y = (clientY - rect.top - camera.y) / camera.k;
    for (const each of nodes) {
      if (each.kind === "paper") continue;
      const b = box(each);
      if (x >= b.left - REACH_PX && x <= b.right + REACH_PX && y >= b.top - REACH_PX && y <= b.bottom + REACH_PX) return canDrop(node, each) ? each : null;
    }
    return null;
  };

  const press = (event: PointerEvent, node: MapNode) => {
    dropped.current = false;
    pressed.current = { node, x: event.clientX, y: event.clientY };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const from = pressed.current;
    if (!from) return;
    if (!drag && Math.hypot(event.clientX - from.x, event.clientY - from.y) < START_PX) return;
    if (!drag) event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ node: from.node, x: event.clientX, y: event.clientY, target: under(from.node, event.clientX, event.clientY) });
  };
  const release = () => {
    pressed.current = null;
    if (!drag) return;
    dropped.current = true;
    setDrag(null);
    if (drag.target) onDrop(drag.node, drag.target);
  };
  const cancel = useCallback(() => {
    if (pressed.current) dropped.current = true;
    pressed.current = null;
    setDrag(null);
  }, []);

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dragging, cancel]);

  /** True once after a drag: the click that ends it opens nothing. */
  const swallowClick = () => {
    const was = dropped.current;
    dropped.current = false;
    return was;
  };

  return { drag, press, move, release, cancel, swallowClick };
}
