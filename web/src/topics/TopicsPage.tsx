import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, onNoteEvent, type Folder, type Paper } from "../api";
import { onFiled } from "../library/inbox";
import { onBack } from "../ui/banks";
import { go, topicsHref, type Route, type TopicView } from "../nav";
import { TopBar } from "../ui/TopBar";
import { FolderView } from "./FolderView";
import { MapView } from "./MapView";
import { withPinned, travel } from "./model";
import { OutlineView } from "./OutlineView";
import { Spinner } from "../ui/Spinner";
import { Scroller } from "../ui/Scroller";
import { kept } from "../settings/registry";

const OPEN_KEY = kept.topicsOpen.key;
/* An agent filing papers one by one writes many events; the page asks once they pause this long. */
const SETTLE_MS = 300;
const VIEWS: { value: TopicView; label: string }[] = [
  { value: "map", label: "Map" },
  { value: "outline", label: "Outline" },
  { value: "folders", label: "Folders" },
];

function remembered(): string[] {
  try {
    const kept = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
}

export function TopicsPage({ route }: { route: Extract<Route, { page: "topics" }> }) {
  const [shelf, setShelf] = useState<{ folders: Folder[]; papers: Map<string, Paper> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string[]>(remembered);

  const load = useCallback(() => {
    return api.topics().then(
      (found) => setShelf({ folders: found.folders, papers: new Map(found.papers.map((paper) => [paper.id, paper])) }),
      (reason: Error) => setError(reason.message),
    );
  }, []);

  useEffect(() => {
    document.title = "Topics";
    load();
  }, [load]);
  useEffect(() => onFiled(() => void load()), [load]);
  useEffect(() => {
    let timer: number | undefined;
    const stop = onNoteEvent((event) => {
      if (event.kind !== "folders") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(load, SETTLE_MS);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [load]);
  useEffect(() => {
    if (!error) return;
    return onBack(() => {
      setError(null);
      load();
    });
  }, [error, load]);
  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify(open));
    } catch {
      /* a private window keeps nothing */
    }
  }, [open]);

  const folders = useMemo(() => (shelf ? withPinned(shelf.folders, shelf.papers) : []), [shelf]);

  const changed = (paper: Paper) =>
    setShelf((was) => was && { ...was, papers: new Map(was.papers).set(paper.id, { ...was.papers.get(paper.id), ...paper }) });
  const removed = (id: string) => {
    setShelf((was) => {
      if (!was) return was;
      const papers = new Map(was.papers);
      papers.delete(id);
      const prune = (list: Folder[]): Folder[] =>
        list.map((folder) => ({ ...folder, papers: folder.papers.filter((each) => each !== id), folders: prune(folder.folders) }));
      return { folders: prune(was.folders), papers };
    });
  };

  const show = (view: TopicView | null) => {
    if (!view || view === route.view) return;
    travel(() => go(topicsHref(view, route.at), true));
  };

  const empty = shelf && folders.length === 0;
  return (
    <div className="flex h-full flex-col">
      <TopBar place="topics">
        <SegmentedControl aria-label="View" value={route.view} onValueChange={(value) => show(value as TopicView | null)} className="pb-segmented">
          <SegmentedControlIndicator className="pb-segmented-indicator" />
          {VIEWS.map((view) => (
            <SegmentedControlItem key={view.value} value={view.value} className="pb-segmented-item">
              {view.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </TopBar>
      {error ? <p className="mt-8 text-center text-[var(--color-danger)]">{error}</p> : null}
      <Spinner active={!shelf && !error} label="Loading topics" className="mt-10" />
      {empty ? <p className="mt-16 text-center text-[var(--color-ink-faint)]">Papers you add are sorted here by topic.</p> : null}
      {shelf && !empty ? (
        route.view === "map" ? (
          <div className="min-h-0 flex-1">
            <MapView
              folders={folders}
              papers={shelf.papers}
              open={open}
              onToggle={(key, opened) => setOpen((was) => (opened ? [...was.filter((each) => each !== key), key] : was.filter((each) => each !== key)))}
            />
          </div>
        ) : (
          <Scroller className="min-h-0 flex-1" barTop={8}>
            <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
              {route.view === "outline" ? (
                <OutlineView folders={folders} papers={shelf.papers} open={open} onOpenChange={setOpen} />
              ) : (
                <FolderView
                  folders={folders}
                  papers={shelf.papers}
                  at={route.at}
                  onOpen={(key) => go(topicsHref("folders", key))}
                  onChanged={changed}
                  onRemoved={removed}
                  onReload={load}
                />
              )}
            </main>
          </Scroller>
        )
      ) : null}
    </div>
  );
}
