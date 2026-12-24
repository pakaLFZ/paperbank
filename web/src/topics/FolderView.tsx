import { Button } from "@ui-sdk/react/button";
import clsx from "clsx";
import { Folder as FolderIcon, Pin } from "lucide-react";
import type { Folder, Paper } from "../api";
import { PaperRow } from "../library/PaperRow";
import { FolderTools } from "./FolderTools";
import type { FolderEdits } from "./useFolderEdits";
import { PINNED, trail, travelName } from "./model";

/** Folder tiles; pressing one goes into it at once (no motion), and its name stands in the path above. */
export function FolderView({ folders, papers, at, onOpen, onChanged, onRemoved, edits }: {
  folders: Folder[];
  papers: Map<string, Paper>;
  at: string | null;
  onOpen: (key: string | null) => void;
  onChanged: (paper: Paper) => void;
  onRemoved: (paper: string) => void;
  edits: FolderEdits;
}) {
  const path = at ? trail(folders, at) : [];
  const here = path.at(-1);
  const tiles = here ? here.folders : folders;
  const listed: Paper[] = [];
  for (const id of here?.papers ?? []) {
    const paper = papers.get(id);
    if (paper) listed.push(paper);
  }

  return (
    <div>
      <nav aria-label="Path" className="flex min-h-9 flex-wrap items-center gap-x-1 px-1">
        <Crumb label="Topics" current={!here} onPress={() => onOpen(null)} />
        {path.map((folder, index) => (
          <span key={folder.key} className="flex items-center gap-x-1">
            <span aria-hidden="true" className="text-[var(--color-ink-faint)] opacity-50">/</span>
            <Crumb label={folder.label} current={index === path.length - 1} onPress={() => onOpen(folder.key)} travel={travelName(folder.key)} />
          </span>
        ))}
        {here?.path ? <FolderTools key={here.path} folder={here} edits={edits} onRemoved={() => onOpen(path.at(-2)?.key ?? null)} /> : null}
      </nav>
      {tiles.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {tiles.map((folder) => (
            <li key={folder.key}>
              <Button onClick={() => onOpen(folder.key)} className="pb-tile">
                {folder.key === PINNED ? (
                  <Pin size={18} strokeWidth={1.5} aria-hidden="true" className="pb-tile-icon" />
                ) : (
                  <FolderIcon size={18} strokeWidth={1.5} aria-hidden="true" className="pb-tile-icon" />
                )}
                <span className="pb-tile-label" style={{ viewTransitionName: travelName(folder.key) }}>
                  {folder.label}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {listed.length ? (
        <ul className={clsx(tiles.length ? "mt-8" : "mt-4")}>
          {listed.map((paper) => (
            <PaperRow
              key={paper.id}
              paper={paper}
              appear={false}
              onRenamed={(renamed) => onChanged({ ...paper, title: renamed.title })}
              onPinned={onChanged}
              onRemoved={() => onRemoved(paper.id)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Crumb({ label, current, onPress, travel }: { label: string; current: boolean; onPress: () => void; travel?: string }) {
  return (
    <Button
      onClick={onPress}
      aria-current={current ? "location" : undefined}
      className={clsx(
        "rounded-[var(--radius-control)] px-2 py-1 text-[14px] transition-colors",
        current ? "font-medium text-[var(--color-ink)]" : "text-[var(--color-ink-faint)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
      )}
    >
      <span style={travel ? { viewTransitionName: travel } : undefined}>{label}</span>
    </Button>
  );
}
