import { useEffect, useState } from "react";
import { server, type Dropped } from "../api";
import { api } from "../api";
import { toast } from "../ui/toast";

/*
 * PDFs dropped on the Library page, files or whole folders. Each becomes a row from the moment it is dropped:
 * its upload fills the row's bar from left to right, then the server files it (POST /api/inbox, which runs
 * `paperbank ingest`). The rows live here, outside the page, so leaving the Library does not lose them.
 */

export type Upload = {
  key: number;
  name: string;
  sent: number;
  id: string | null;
  status: "uploading" | Dropped["status"];
  reason: string | null;
};

const PARALLEL = 3;
const POLL_MS = 1500;
const DONE_SHOWN_MS = 2500;
let nextKey = 0;
let uploads: Upload[] = [];
const queue: { key: number; file: File }[] = [];
let sending = 0;
let polling = false;
const listeners = new Set<(uploads: Upload[]) => void>();
const filedListeners = new Set<() => void>();

function publish(): void {
  uploads = [...uploads];
  for (const listener of listeners) listener(uploads);
}

function patch(key: number, changes: Partial<Upload>): void {
  uploads = uploads.map((each) => (each.key === key ? { ...each, ...changes } : each));
  publish();
}

export function useUploads(): Upload[] {
  const [shown, setShown] = useState(uploads);
  useEffect(() => {
    listeners.add(setShown);
    return () => {
      listeners.delete(setShown);
    };
  }, []);
  return shown;
}

/** Called each time dropped papers have been filed, so the list can show them. */
export function onFiled(listener: () => void): () => void {
  filedListeners.add(listener);
  return () => {
    filedListeners.delete(listener);
  };
}

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

async function filesOf(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return [await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: File[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return found;
    for (const child of batch) found.push(...(await filesOf(child)));
  }
}

/** Every PDF in a drop: the files dropped and every PDF inside a dropped folder, however deep. */
export async function pdfsIn(transfer: DataTransfer): Promise<File[]> {
  const entries: FileSystemEntry[] = [];
  const loose: File[] = [];
  for (const item of Array.from(transfer.items)) {
    const entry = item.kind === "file" ? item.webkitGetAsEntry?.() : null;
    if (entry) entries.push(entry);
    else if (item.kind === "file") {
      const file = item.getAsFile();
      if (file) loose.push(file);
    }
  }
  const files = [...loose];
  for (const entry of entries) files.push(...(await filesOf(entry)));
  return files.filter(isPdf);
}

export function addPdfs(files: File[]): void {
  for (const file of files) {
    const key = ++nextKey;
    uploads.push({ key, name: file.name, sent: 0, id: null, status: "uploading", reason: null });
    queue.push({ key, file });
  }
  publish();
  pump();
}

function pump(): void {
  while (sending < PARALLEL && queue.length) {
    const { key, file } = queue.shift()!;
    sending++;
    send(key, file).finally(() => {
      sending--;
      pump();
    });
  }
}

function send(key: number, file: File): Promise<void> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", server("/api/inbox"));
    request.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) patch(key, { sent: event.loaded / event.total });
    };
    request.onload = () => {
      let answer: (Dropped & { error?: { missing: string } }) | null = null;
      try {
        answer = JSON.parse(request.responseText);
      } catch {
        answer = null;
      }
      if (request.status === 200 && answer && !answer.error) {
        patch(key, { sent: 1, id: answer.id, status: answer.status });
        watch();
      } else {
        finish(key, "error", answer?.error?.missing ?? `HTTP ${request.status}`);
      }
      resolve();
    };
    request.onerror = () => {
      finish(key, "error", "the upload did not reach the server");
      resolve();
    };
    request.send(file);
  });
}

const DONE_TEXT: Record<string, string> = {
  added: "added to the library",
  duplicate: "is already in the library",
  review: "went to review",
  error: "could not be filed",
};

function finish(key: number, status: Upload["status"], reason: string | null): void {
  const upload = uploads.find((each) => each.key === key);
  if (!upload) return;
  patch(key, { status, reason });
  if (status !== "added") {
    toast(`${upload.name} ${DONE_TEXT[status] ?? status}${reason ? `: ${reason}` : ""}`, status === "duplicate" ? "plain" : "danger");
  }
  window.setTimeout(() => {
    uploads = uploads.filter((each) => each.key !== key);
    publish();
  }, status === "added" || status === "duplicate" ? DONE_SHOWN_MS : DONE_SHOWN_MS * 4);
}

function watch(): void {
  if (polling) return;
  polling = true;
  const tick = async () => {
    let filed = 0;
    try {
      const state = await api.inbox();
      for (const upload of uploads) {
        if (!upload.id || (upload.status !== "waiting" && upload.status !== "filing")) continue;
        const seen = state.files.find((each) => each.id === upload.id);
        if (!seen) continue;
        if (seen.status === "waiting" || seen.status === "filing") patch(upload.key, { status: seen.status });
        else {
          if (seen.status === "added") filed++;
          finish(upload.key, seen.status, seen.status === "added" ? null : seen.reason);
        }
      }
    } catch {
      /* the next tick asks again */
    }
    if (filed) {
      toast(filed === 1 ? "1 paper added to the library" : `${filed} papers added to the library`);
      for (const listener of filedListeners) listener();
    }
    const pending = uploads.some((each) => each.status === "uploading" || each.status === "waiting" || each.status === "filing");
    if (pending) window.setTimeout(tick, POLL_MS);
    else polling = false;
  };
  window.setTimeout(tick, POLL_MS);
}
