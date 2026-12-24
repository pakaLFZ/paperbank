import { Button } from "@ui-sdk/react/button";
import clsx from "clsx";
import { Ellipsis } from "lucide-react";
import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { Paper } from "../api";
import { readSoon } from "../library/PaperRow";
import { linkClick, readHref } from "../nav";
import { box, type MapNode } from "./mapLayout";
import { PINNED, travelName } from "./model";

const RENAME_MIN_W = 168;

/** Where a node's menu opens, in the window. */
export type At = { x: number; y: number };

/** One folder or paper of the map. Pointed at or focused, it shows a menu button at its outer end; F2 renames a folder, the Menu key opens the menu. */
export function MapNodeView({ node, papers, onToggle, onMenu, onRename, renaming, onRenamed, held, target, leaving }: {
  node: MapNode;
  papers: Map<string, Paper>;
  onToggle?: (node: MapNode) => void;
  onMenu?: (node: MapNode, at: At) => void;
  onRename?: (node: MapNode) => void;
  renaming?: boolean;
  /** The new name, or null when it was left as it is; `byKey` when Enter or Escape ended it, so the focus goes back to the folder. */
  onRenamed?: (node: MapNode, name: string | null, byKey: boolean) => void;
  /** Being dragged. */
  held?: boolean;
  /** What is dragged would land here. */
  target?: boolean;
  leaving?: boolean;
}) {
  const b = box(node);
  const wide = renaming ? Math.max(node.w, RENAME_MIN_W) : node.w;
  const style = {
    transform: `translate(${renaming && node.side < 0 ? b.right - wide : b.left}px, ${b.top}px)`,
    width: wide,
    height: node.h,
    "--side": node.side,
  } as CSSProperties;
  const className = clsx("pb-map-node", leaving && "is-leaving", held && "is-held", target && "is-target", node.side < 0 && "is-left");

  if (node.kind === "root") {
    return (
      <div data-map-key="" className={clsx(className, "pb-map-root")} style={style}>
        {node.label}
      </div>
    );
  }
  if (renaming) {
    return (
      <div data-map-node className={clsx(className, "is-renaming")} style={style}>
        <NameField name={node.label} onDone={(name, byKey) => onRenamed?.(node, name, byKey)} />
      </div>
    );
  }
  const editable = onMenu && node.key !== PINNED;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!editable || leaving) return;
    const menu = event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
    if (!menu && !(event.key === "F2" && node.kind === "folder")) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    if (menu) onMenu(node, { x: rect.left, y: rect.bottom + 4 });
    else onRename?.(node);
  };
  return (
    <div data-map-node data-map-key={node.key} className={className} style={style} onKeyDown={onKeyDown}>
      {node.kind === "folder" ? <FolderBody node={node} leaving={leaving} onToggle={onToggle} /> : <PaperBody node={node} papers={papers} leaving={leaving} />}
      {editable && !leaving ? (
        <button
          type="button"
          data-map-more
          aria-label={`Edit ${node.label}`}
          aria-haspopup="menu"
          className="pb-map-more"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu(node, { x: rect.left, y: rect.bottom + 4 });
          }}
        >
          <Ellipsis size={15} strokeWidth={1.8} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

function FolderBody({ node, leaving, onToggle }: { node: MapNode; leaving?: boolean; onToggle?: (node: MapNode) => void }) {
  return (
    <Button
      tabIndex={leaving ? -1 : undefined}
      aria-expanded={node.open}
      aria-label={`${node.open ? "Close" : "Open"} ${node.label}`}
      onClick={() => onToggle?.(node)}
      className={clsx("pb-map-folder", node.depth === 1 ? "is-top" : "is-sub", node.open && "is-open")}
    >
      <span className="truncate" style={node.depth === 1 && !leaving ? { viewTransitionName: travelName(node.key) } : undefined}>
        {node.label}
      </span>
    </Button>
  );
}

function PaperBody({ node, papers, leaving }: { node: MapNode; papers: Map<string, Paper>; leaving?: boolean }) {
  const paper = node.paper ? papers.get(node.paper) : undefined;
  const href = readHref(node.paper ?? "", paper?.read?.page ?? null);
  return (
    <a
      href={href}
      draggable={false}
      tabIndex={leaving ? -1 : undefined}
      {...readSoon(node.paper ?? "", paper?.read?.page ?? null)}
      onClick={(event) => linkClick(event, href)}
      className="pb-map-paper"
    >
      <span className="pb-map-dot" aria-hidden="true" />
      <span className="truncate">{node.label}</span>
    </a>
  );
}

/** The folder's name turned into a field where it stands: Enter or leaving it saves, Escape keeps the old name. */
function NameField({ name, onDone }: { name: string; onDone: (name: string | null, byKey: boolean) => void }) {
  const finished = useRef(false);
  const finish = (value: string | null, byKey: boolean) => {
    if (finished.current) return;
    finished.current = true;
    onDone(value, byKey);
  };
  return (
    <input
      autoFocus
      defaultValue={name}
      aria-label="Folder name"
      spellCheck={false}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value, false)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") finish(event.currentTarget.value, true);
        else if (event.key === "Escape") finish(null, true);
      }}
      className="pb-map-name"
    />
  );
}
