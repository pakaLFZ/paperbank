export type Paper = {
  id: string;
  title: string;
  authors: string | null;
  year: number | null;
  container: string | null;
  container_short: string | null;
  doi: string | null;
  kind: string | null;
  total_pages: number | null;
  label: string;
  read?: { page: number; at: string } | null;
  noted?: string | null;
  pinned?: string | null;
  added?: string | null;
};

/** A Topics folder; `path` ("Batteries/Cathodes") only on one a person or an agent made, which can be renamed and removed. */
export type Folder = { key: string; label: string; papers: string[]; folders: Folder[]; path?: string };

/** One edit of the hand-made folders: papers filed (an empty path: sorted automatically again), folders made and dropped. The server answers each with the edit that takes it back. */
export type FolderEdit = { file?: Record<string, string>; make?: Record<string, number | null>; drop?: string[] };

/** One link of the Links map: `from` cites `to`. Found in the registry's reference list, in the paper's own text (`page`), or made by hand. */
export type PaperLink = { from: string; to: string; by: "list" | "text" | "hand"; page: number | null; label: string };

export type Cluster = { key: string; label: string; papers: string[] };

export type LinksMap = { links: PaperLink[]; hidden: PaperLink[]; clusters: Cluster[]; places: Record<string, [number, number]> };

/** A work the library cites and does not hold, as the registry's reference lists tell it; `cited_by`: the library papers citing it. */
export type MissingWork = { doi: string; title: string; author: string; year: number | null; container: string; cited_by: string[] };

type Pair = { from: string; to: string; label?: string };

/** One edit of the Links map; the server answers each with the edit that takes it back. */
export type LinksEdit = { link?: Pair[]; cut?: Pair[]; clear?: Pair[]; hide?: Pair[]; place?: Record<string, [number, number] | null> };

export type Citation = { bibtex: string; ris: string; text: string | null; style: string };

export type CiteStyle = { key: string; label: string; example: string | null };

/** The library's settings; `ingest_jobs` (papers read and looked up at once while filing) is absent from servers older than it. */
export type Settings = { cite_style: string; cite_styles: CiteStyle[]; ingest_jobs?: number };

/** What a citation in a paper points to (worked out in the reader, reader/citedLookup.ts): its entry's words, its DOI, and the library paper it is, if any. */
export type Reference = {
  n: number | null;
  label: string | null;
  text: string;
  doi: string | null;
  by: "doi" | "title" | null;
  paper: Pick<Paper, "id" | "label" | "title" | "authors" | "year" | "container"> | null;
  citation: { text: string | null; style: string } | null;
  source: "pdf" | "registry";
};

export type Dropped = { id: string; name: string; status: "waiting" | "filing" | "added" | "review" | "duplicate" | "error"; reason: string | null };

export type PageHit = { id: string; page: number; snippet: string; title: string; year: number | null };

export type Kind = "highlight" | "underline" | "region" | "ink" | "text" | "note";

export type Anchor = {
  rects?: number[][];
  box?: number[];
  paths?: number[][][];
  width?: number;
  size?: number;
  point?: number[];
};

export type Message = { id: string; note: string; author: string; body: string; at: string };

export type Note = {
  id: string;
  paper: string;
  page: number;
  kind: Kind;
  color: string;
  anchor: Anchor;
  quote: string;
  body: string;
  tags: string[];
  author: string;
  created: string;
  updated: string;
  deleted: string | null;
  shot: boolean;
  snippet?: string | null;
  replies?: number;
  messages?: Message[];
  source?: Paper | null;
};

export type NewNote = {
  paper: string;
  page: number;
  kind: Kind;
  anchor: Anchor;
  color: string;
  quote?: string;
  body?: string;
  tags?: string[];
  shot?: string;
  /** Made by the reader (12 hex digits), so the note has its id before the server knows it. */
  id?: string;
};

export type Changes = Partial<Pick<Note, "body" | "color" | "tags" | "anchor" | "quote">>;

/** Words the reader selected: their page, the text, and one rectangle per line as fractions of the page. */
export type Selection = { page: number; quote: string; rects: number[][] };

/** An agent's request that the reader look at a page, or at a sentence on it (`paperbank invite`). */
export type Invitation = {
  id: string;
  paper: string;
  page: number;
  rects: number[][];
  quote: string;
  text: string;
  author: string;
  created: string;
  status: "pending" | "followed" | "declined";
  source?: Paper | null;
};

export type NoteQuery = {
  q?: string;
  paper?: string;
  color?: string;
  tag?: string;
  kind?: string;
  commented?: boolean;
  deleted?: boolean;
  limit?: number;
};

/*
 * Where the paperbank server answers. In a browser the page comes from the server itself, so paths stay relative;
 * a desktop shell (Tauri) serves the page from its bundle and sets window.__PAPERBANK_SERVER__ to the local
 * server it started, e.g. "http://127.0.0.1:8890". Every server address in the app goes through server().
 */
const SERVER = ((window as { __PAPERBANK_SERVER__?: string }).__PAPERBANK_SERVER__ ?? "").replace(/\/$/, "");

/** True in the desktop app (its shell sets the server address); false in a browser. */
export const DESKTOP = SERVER !== "";

export function server(path: string): string {
  return path.startsWith("/") ? SERVER + path : path;
}

export type Attached = { url: string; name: string; size: number; type: string };

/* Files chosen in a comment but not yet stored: their local address, and the lasting one when the upload lands. */
const uploading = new Map<string, Promise<string>>();

export function uploadFile(file: File): { address: string; saved: Promise<string> } {
  const address = URL.createObjectURL(file);
  const saved = fetch(server("/api/files"), { method: "POST", body: file, headers: { "X-Filename": encodeURIComponent(file.name) } })
    .then((answer) => answer.json())
    .then((stored: Attached & { error?: { missing: string } }) => {
      if (stored.error) throw new Error(stored.error.missing);
      return stored.url;
    });
  uploading.set(address, saved);
  void saved.finally(() => window.setTimeout(() => uploading.delete(address), 60_000));
  return { address, saved };
}

/** A comment's text with every local file address replaced by the stored file's, once its upload has landed. */
async function settled(text: string): Promise<string> {
  for (const [address, saved] of uploading) {
    if (text.includes(address)) text = text.split(address).join(await saved);
  }
  return text;
}

const OLDER = "The paperbank that serves this library is older than this app. On that computer, run: paperbank update --restart";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  const text = (body as { body?: unknown } | undefined)?.body;
  if (typeof text === "string" && text.includes("blob:")) body = { ...(body as object), body: await settled(text) };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "Content-Type": "application/json" };
  }
  const answer = await fetch(server(path), init).catch(() => {
    throw new Error("The library does not answer.");
  });
  const data = await answer.json();
  if (!answer.ok) {
    const error = data?.error;
    /* The server knows no such request: it is older than these pages. */
    if (answer.status === 404 && error?.code === "not_found" && error.missing === "a known path") throw Object.assign(new Error(OLDER), { status: 404 });
    throw Object.assign(new Error(error ? `${error.missing}` : `HTTP ${answer.status}`), { status: answer.status });
  }
  return data as T;
}

function query(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || value === false) continue;
    search.set(key, value === true ? "1" : String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export type ZoteroJob = {
  running: boolean;
  phase: "reading" | "filing" | "marks" | "writing" | "done" | "failed" | null;
  done: number;
  total: number;
  summary: Record<string, unknown> | null;
  error: { missing: string; fix?: string } | null;
};
export type ZoteroState = { default_folder: string; default_found: boolean; import: ZoteroJob; export: ZoteroJob };

export const api = {
  library: (q: string) => call<{ papers: Paper[]; pages: PageHit[] }>("GET", `/api/library${query({ q })}`),
  paper: (id: string) => call<Paper & { record: { csl?: Record<string, unknown> } | null }>("GET", `/api/paper/${id}`),
  notes: (params: NoteQuery) => call<{ notes: Note[] }>("GET", `/api/notes${query(params)}`),
  note: (id: string) => call<Note>("GET", `/api/notes/${id}`),
  meta: () => call<{ tags: string[]; colors: string[] }>("GET", "/api/notes-meta"),
  create: (note: NewNote) => call<Note>("POST", "/api/notes", note),
  update: (id: string, changes: Changes & { shot?: string }) =>
    call<Note>("PATCH", `/api/notes/${id}`, changes),
  remove: (id: string) => call<Note>("DELETE", `/api/notes/${id}`),
  restore: (id: string) => call<Note>("POST", `/api/notes/${id}/restore`),
  reply: (id: string, body: string) => call<Note>("POST", `/api/notes/${id}/messages`, { body }),
  unreply: (id: string, message: string) => call<Note>("DELETE", `/api/notes/${id}/messages/${message}`),
  read: (paper: string, page: number) => call<{ ok: boolean }>("POST", "/api/reading", { paper, page }),
  viewing: (seen: { paper: string | null; page: number | null; selection: Selection | null }) => call<unknown>("POST", "/api/viewing", seen),
  invitations: () => call<{ invitations: Invitation[] }>("GET", "/api/invitations?pending=1"),
  answer: (id: string, answer: "followed" | "declined") => call<Invitation>("POST", `/api/invitations/${id}`, { answer }),
  cite: (paper: string) => call<Citation>("GET", `/api/cite/${paper}`),
  zotero: () => call<ZoteroState>("GET", "/api/zotero"),
  zoteroImport: (folder: string) => call<ZoteroJob>("POST", "/api/zotero/import", folder ? { folder } : {}),
  zoteroExport: () => call<ZoteroJob>("POST", "/api/zotero/export", {}),
  format: (item: Record<string, unknown>) => call<{ text: string | null; style: string }>("POST", "/api/format", { item }),
  settings: () => call<Settings>("GET", "/api/settings"),
  saveSettings: (changes: Partial<Pick<Settings, "cite_style" | "ingest_jobs">>) => call<Settings>("PATCH", "/api/settings", changes),
  inbox: () => call<{ running: boolean; files: Dropped[] }>("GET", "/api/inbox"),
  rename: (paper: string, title: string) => call<Paper>("PATCH", `/api/paper/${paper}`, { title }),
  pin: (paper: string, pinned: boolean) => call<Paper>("PATCH", `/api/paper/${paper}`, { pinned }),
  topics: () => call<{ folders: Folder[]; papers: Paper[] }>("GET", "/api/topics"),
  foldersFor: (paper?: string) => call<{ folders: string[]; folder: string | null }>("GET", `/api/folders${query({ paper })}`),
  editFolders: (edit: FolderEdit) => call<{ undo: FolderEdit }>("POST", "/api/folders", edit),
  renameFolder: (folder: string, to: string) => call<{ folder: string; undo: FolderEdit }>("PATCH", "/api/folders", { folder, to }),
  removeFolder: (folder: string) => call<{ folder: string; undo: FolderEdit }>("DELETE", `/api/folders${query({ folder })}`),
  links: () => call<LinksMap>("GET", "/api/links"),
  missingWorks: (paper: string | null) => call<{ works: MissingWork[] }>("GET", `/api/links/missing${query({ paper: paper ?? undefined, limit: 300 })}`),
  editLinks: (edit: LinksEdit) => call<{ undo: LinksEdit }>("POST", "/api/links", edit),
  removePaper: (paper: string, notes: boolean) =>
    call<{ removed: boolean; notes_deleted: number }>("DELETE", `/api/paper/${paper}${query({ notes })}`),
};

/** One write. A "library" event says the library's papers changed; "back" is made here when the stream stands again after a break, so what was written meanwhile is asked for. A "navigate" event carries the reader's address in `message` (`paperbank open` with a desktop app connected). */
export type NoteEvent = { seq: number; kind: string; note: string; author: string; message?: string | null };

/** One shared stream of note writes, from the browser or an agent's CLI. */
const listeners = new Set<(event: NoteEvent) => void>();
let source: EventSource | null = null;
let broken = false;

export function onNoteEvent(listener: (event: NoteEvent) => void): () => void {
  listeners.add(listener);
  if (!source) {
    source = new EventSource(server(DESKTOP ? "/api/events?client=desktop" : "/api/events"));
    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as NoteEvent;
      for (const each of listeners) each(event);
    };
    source.onerror = () => {
      broken = true;
    };
    source.onopen = () => {
      if (!broken) return;
      broken = false;
      for (const each of listeners) each({ seq: 0, kind: "back", note: "", author: "" });
    };
  }
  return () => {
    listeners.delete(listener);
  };
}
