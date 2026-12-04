import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel, type TreeItemData } from "@ui-sdk/react/tree";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import type { Folder, Paper } from "../api";
import { readSoon } from "../library/PaperRow";
import { go, linkClick, readHref } from "../nav";
import { paperKey, paperOf, travelName } from "./model";

type Row = TreeItemData & { paper?: string; depth: number };

function rows(folder: Folder, depth: number, papers: Map<string, Paper>): Row {
  const children: Row[] = [];
  for (const inner of folder.folders) children.push(rows(inner, depth + 1, papers));
  for (const id of folder.papers) {
    children.push({ value: paperKey(folder.key, id), label: papers.get(id)?.title || id.slice(0, 12), paper: id, depth: depth + 1 });
  }
  return { value: folder.key, label: folder.label, children, depth };
}

/** Expandable bullet points: folders open and close in place, papers open in the reader. */
export function OutlineView({ folders, papers, open, onOpenChange }: {
  folders: Folder[];
  papers: Map<string, Paper>;
  open: string[];
  onOpenChange: (open: string[]) => void;
}) {
  const items = useMemo(() => folders.map((folder) => rows(folder, 1, papers)), [folders, papers]);
  return (
    <Tree
      aria-label="Topics"
      items={items}
      mode="none"
      expanded={open}
      onExpandedChange={(next) => onOpenChange(next)}
      onAction={(value, { event }) => {
        const paper = paperOf(value);
        if (!paper) return;
        event?.preventDefault();
        go(readHref(paper, papers.get(paper)?.read?.page ?? null));
      }}
      className="pb-tree"
    >
      <Rows items={items} papers={papers} />
    </Tree>
  );
}

function Rows({ items, papers }: { items: Row[]; papers: Map<string, Paper> }) {
  return items.map((item) => {
    if (item.paper) {
      const paper = papers.get(item.paper);
      const href = readHref(item.paper, paper?.read?.page ?? null);
      return (
        <TreeItem key={item.value} value={item.value}>
          <TreeItemLabel
            render={<a href={href} onClick={(event) => linkClick(event, href)} {...readSoon(item.paper, paper?.read?.page ?? null)} />}
            className="pb-tree-row is-paper"
          >
            <span className="pb-tree-bullet" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <span className="pb-tree-cite">{paper?.label}</span>
          </TreeItemLabel>
        </TreeItem>
      );
    }
    return (
      <TreeItem key={item.value} value={item.value}>
        <TreeItemLabel className="pb-tree-row is-folder" data-depth={item.depth}>
          <TreeItemIndicator className="pb-tree-chevron">
            <ChevronRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </TreeItemIndicator>
          <span className="truncate" style={item.depth === 1 ? { viewTransitionName: travelName(item.value) } : undefined}>
            {item.label}
          </span>
        </TreeItemLabel>
        <TreeGroup className="pb-tree-group">
          <Rows items={(item.children ?? []) as Row[]} papers={papers} />
        </TreeGroup>
      </TreeItem>
    );
  });
}
