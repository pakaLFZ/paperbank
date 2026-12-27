import { api, type Changes, type NewNote, type Note } from "../api";
import { kept } from "../settings/registry";
import { BANK, onReturn } from "../ui/banks";

/*
 * Every change the reader makes to a note is kept here first, in this browser, and sent to the server in the background, one at a time and in order. The page shows the change at once and never waits for an answer. A change that could not be sent stays here, survives a reload, and is tried again; only a change the server refuses is dropped. A note's id is made here, so the note keeps one id from the moment it is drawn and sending it twice changes nothing. In the desktop app a change belongs to the device it was made on and waits until that device is shown and answers.
 */
export type Job = { device?: string } & (
  | { op: "create"; id: string; paper: string; fields: NewNote }
  | { op: "update"; id: string; paper: string; changes: Changes }
  | { op: "remove"; id: string; paper: string }
  | { op: "shot"; id: string; paper: string; shot: string }
);
export type Settled = { job: Job; note: Note | null; refused: boolean };

const STORED = kept.outbox.key;
const REMEMBERED_MS = 60_000;
const RETRY_FIRST_MS = 1000;
const RETRY_MOST_MS = 15_000;

const device = BANK?.key;
const isHere = (job: Job) => !job.device || job.device === device;
let queue: Job[] = stored().filter(isHere);
let flying = false;
let retryIn = 0;
let retryTimer: number | undefined;
const sent: { job: Job; at: number }[] = [];
const shots = new Map<string, string>();
const listeners = new Set<(settled: Settled) => void>();

function stored(): Job[] {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? "[]") as Job[];
  } catch {
    return [];
  }
}

/* Pictures stay in memory only: they are too large for this browser's store, and a note is whole without one. */
function keep(): void {
  try {
    localStorage.setItem(STORED, JSON.stringify([...stored().filter((job) => !isHere(job)), ...queue.filter((job) => job.op !== "shot")]));
  } catch {
    /* a private window keeps the changes for this visit only */
  }
}

function newId(): string {
  let id = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(6))) id += byte.toString(16).padStart(2, "0");
  return id;
}

function localNote(id: string, fields: NewNote): Note {
  const now = new Date().toISOString();
  return {
    id,
    paper: fields.paper,
    page: fields.page,
    kind: fields.kind,
    color: fields.color,
    anchor: fields.anchor,
    quote: fields.quote ?? "",
    body: fields.body ?? "",
    tags: fields.tags ?? [],
    author: "",
    created: now,
    updated: now,
    deleted: null,
    shot: false,
  };
}

function send(job: Job): Promise<Note> {
  if (job.op === "create") return api.create({ ...job.fields, id: job.id });
  if (job.op === "update") return api.update(job.id, job.changes);
  if (job.op === "shot") return api.update(job.id, { shot: job.shot });
  return api.remove(job.id);
}

async function drain(): Promise<void> {
  if (flying || !queue.length) return;
  flying = true;
  const job = queue[0];
  let note: Note | null = null;
  let refused = false;
  try {
    note = await send(job);
  } catch (reason) {
    const status = (reason as { status?: number }).status ?? 0;
    refused = status >= 400 && status < 500;
    if (!refused) {
      flying = false;
      retryIn = Math.min(RETRY_MOST_MS, retryIn ? retryIn * 2 : RETRY_FIRST_MS);
      retryTimer = window.setTimeout(() => void drain(), retryIn);
      return;
    }
  }
  retryIn = 0;
  queue.shift();
  flying = false;
  keep();
  const now = performance.now();
  sent.push({ job, at: now });
  while (sent.length && sent[0].at < now - REMEMBERED_MS) sent.shift();
  for (const each of listeners) each({ job, note, refused });
  void drain();
}

function add(made: Job): void {
  const job = { ...made, device };
  const firstWaiting = flying ? 1 : 0;
  if (job.op === "update") {
    for (let k = queue.length - 1; k >= firstWaiting; k--) {
      const waiting = queue[k];
      if (waiting.id !== job.id) continue;
      if (waiting.op === "create") waiting.fields = { ...waiting.fields, ...job.changes };
      else if (waiting.op === "update") waiting.changes = { ...waiting.changes, ...job.changes };
      else break;
      keep();
      return;
    }
  }
  if (job.op === "remove") {
    let neverSent = false;
    const left: Job[] = [];
    queue.forEach((waiting, k) => {
      if (k < firstWaiting || waiting.id !== job.id) left.push(waiting);
      else if (waiting.op === "create") neverSent = true;
    });
    queue = left;
    if (neverSent) {
      keep();
      return;
    }
  }
  queue.push(job);
  keep();
  void drain();
}

function drainNow(): void {
  window.clearTimeout(retryTimer);
  retryIn = 0;
  void drain();
}
window.addEventListener("online", drainNow);
onReturn(drainNow);
void drain();

export const outbox = {
  /** A new note, as the page shows it from this instant. */
  create(fields: NewNote): Note {
    const id = newId();
    add({ op: "create", id, paper: fields.paper, fields });
    return localNote(id, fields);
  },
  update(id: string, paper: string, changes: Changes): void {
    add({ op: "update", id, paper, changes });
  },
  remove(id: string, paper: string): void {
    add({ op: "remove", id, paper });
  },
  /** The picture of a note (a PNG data address), shown from here until the server has it. */
  shot(id: string, paper: string, shot: string): void {
    shots.set(id, shot);
    add({ op: "shot", id, paper, shot });
  },
  localShot(id: string): string | undefined {
    return shots.get(id);
  },
  waiting(id: string): boolean {
    return queue.some((job) => job.id === id);
  },
  onSettled(listener: (settled: Settled) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** The server's list of a paper's notes as the page should show it: every change still waiting here, and every change sent after the list was asked for, applied on top. `shown` is what the page shows now. */
  over(paper: string, list: Note[], shown: Note[], asked: number): Note[] {
    let notes = list;
    const jobs: Job[] = [];
    for (const each of sent) if (each.at > asked) jobs.push(each.job);
    jobs.push(...queue);
    for (const job of jobs) {
      if (job.paper !== paper) continue;
      if (job.op === "create") {
        if (!notes.some((note) => note.id === job.id)) notes = [...notes, shown.find((note) => note.id === job.id) ?? localNote(job.id, job.fields)];
      } else if (job.op === "update") {
        notes = notes.map((note) => (note.id === job.id ? { ...note, ...job.changes } : note));
      } else if (job.op === "shot") {
        notes = notes.map((note) => (note.id === job.id ? { ...note, shot: true } : note));
      } else {
        notes = notes.filter((note) => note.id !== job.id);
      }
    }
    return notes;
  },
};
