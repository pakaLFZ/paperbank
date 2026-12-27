import clsx from "clsx";
import { ArrowUpRight, Check, Copy, CornerDownLeft, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, type Note } from "../api";
import { linkClick, readHref } from "../nav";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { IconButton } from "../ui/controls";
import { ColorDots } from "./ColorDots";
import { useColors } from "./colors";
import { AttachButton } from "../ui/AttachButton";
import { MarkdownEditor, type EditorHandle } from "./MarkdownEditor";
import { Body, Quote, reference } from "./NoteCard";
import { replyBox } from "./replyBox";

export function citationText(note: Note): string {
  const lines: string[] = [];
  if (note.quote) lines.push(`> ${note.quote}`, `> (${reference(note)})`, "");
  if (note.body.trim()) lines.push(note.body.trim());
  if (!note.quote && !note.body.trim()) lines.push(`(${reference(note)})`);
  return lines.join("\n");
}

/** One note opened: its comment is edited in place and saved as it is typed; replies come and go live. Delete shows only while the pointer is over the note, and asks first. In the reader it is set compact, as the top row is. */
export function NoteDetail({ note, onChange, onRemove, onClose, inReader }: {
  note: Note;
  onChange: (note: Note) => void;
  /** Takes the note away at once; without it the note is marked deleted through onChange. */
  onRemove?: (note: Note) => void;
  /** The Notes page's side panel closes with this; the reader's pane has no Close button (another card, or Escape, closes it). */
  onClose?: () => void;
  inReader?: boolean;
}) {
  const [body, setBody] = useState(note.body);
  const reply = useSyncExternalStore(replyBox.follow, () => replyBox.text(note.id));
  const [tagDraft, setTagDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [full, setFull] = useState<Note>(note);
  const { swatches } = useColors();
  const saveTimer = useRef<number | undefined>(undefined);
  const savePending = useRef<(() => void) | undefined>(undefined);
  const lastSaved = useRef(note.body);
  const replyEditor = useRef<EditorHandle>(null);

  useEffect(() => {
    let live = true;
    api.note(note.id).then((loaded) => {
      if (live) setFull({ ...note, ...loaded, source: note.source });
    });
    return () => {
      live = false;
    };
  }, [note.id, note.updated]);

  useEffect(() => {
    if (note.body !== lastSaved.current) {
      lastSaved.current = note.body;
      setBody(note.body);
    }
  }, [note.body]);

  const commit = (changes: Parameters<typeof api.update>[1]) =>
    api.update(note.id, changes).then((saved) => {
      const merged = { ...note, ...saved, source: note.source };
      setFull(merged);
      onChange(merged);
    });

  const saveBody = (text: string) => {
    window.clearTimeout(saveTimer.current);
    savePending.current = () => {
      window.clearTimeout(saveTimer.current);
      savePending.current = undefined;
      if (text !== lastSaved.current) {
        lastSaved.current = text;
        void commit({ body: text });
      }
    };
    saveTimer.current = window.setTimeout(savePending.current, 500);
  };

  useEffect(
    () => () => {
      savePending.current?.();
      replyBox.close(note.id);
    },
    [note.id],
  );

  const sendReply = () => {
    const text = reply;
    if (!text.trim()) return;
    replyBox.write(note.id, "");
    const local = { id: `local-${Date.now()}`, note: note.id, author: "user", body: text, at: new Date().toISOString() };
    setFull((was) => ({ ...was, messages: [...(was.messages ?? []), local] }));
    api.reply(note.id, text).then(
      (saved) => {
        const merged = { ...note, ...saved, source: note.source };
        setFull(merged);
        onChange(merged);
      },
      () => {
        setFull((was) => ({ ...was, messages: was.messages?.filter((message) => message.id !== local.id) }));
        replyBox.giveBack(note.id, text, local.at);
      },
    );
  };

  const remove = () => {
    if (onRemove) return onRemove(note);
    onChange({ ...note, deleted: new Date().toISOString() });
    api.remove(note.id).catch(() => onChange(note));
  };

  const restore = () => {
    onChange({ ...note, deleted: null });
    api.restore(note.id).catch(() => onChange(note));
  };

  const addTag = () => {
    const words = tagDraft.split(/[\s,]+/).filter(Boolean);
    if (words.length) void commit({ tags: [...note.tags, ...words] });
    setTagDraft("");
  };

  const copy = () => {
    void navigator.clipboard.writeText(citationText({ ...note, body })).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };

  const href = readHref(note.paper, note.page, note.id);
  return (
    <div className={clsx("group flex flex-col", inReader ? "gap-2.5" : "gap-4")}>
      <div className={clsx("flex items-center gap-0.5", inReader && "-my-1 -mr-1")}>
        <a
          href={href}
          onClick={(event) => linkClick(event, href)}
          className={clsx("min-w-0 flex-1 truncate rounded-[var(--radius-control)] px-1 py-1 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]", inReader ? "text-[12.5px]" : "text-[13px]")}
        >
          {reference(note)}
          {!inReader ? <ArrowUpRight size={13} strokeWidth={1.8} className="mb-0.5 ml-1 inline" /> : null}
        </a>
        <IconButton label={copied ? "Copied" : "Copy with reference"} onClick={copy} className={clsx(inReader && "size-7")}>
          {copied ? <Check size={15} strokeWidth={1.8} /> : <Copy size={15} strokeWidth={1.6} />}
        </IconButton>
        {note.deleted ? (
          <IconButton label="Restore" onClick={restore}>
            <RotateCcw size={15} strokeWidth={1.6} />
          </IconButton>
        ) : (
          <ConfirmDelete onDelete={remove} hidden className={clsx(inReader && "size-7")} />
        )}
        {onClose && !inReader ? (
          <IconButton label="Close" keys="Esc" onClick={onClose}>
            <X size={16} strokeWidth={1.6} />
          </IconButton>
        ) : null}
      </div>
      <Quote note={note} compact={inReader} />
      {note.kind === "text" ? null : (
        <MarkdownEditor
          value={body}
          onChange={(text) => {
            setBody(text);
            saveBody(text);
          }}
          placeholder="Write a comment"
          className={clsx("rounded-[var(--radius-control)] bg-[var(--color-whisper)]", inReader ? "min-h-[2.2em] px-2.5 py-1.5 [&_.cm-editor]:text-[13px]" : "min-h-[3em] px-3 py-2.5")}
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {note.tags.map((tag) => (
          <button
            key={tag}
            type="button"
            aria-label={`Remove tag ${tag}`}
            onClick={() => void commit({ tags: note.tags.filter((t) => t !== tag) })}
            className="group inline-flex items-center gap-1 rounded-[var(--radius-chip)] px-1.5 py-0.5 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)]"
          >
            #{tag}
            <X size={11} className="opacity-0 transition-opacity group-hover:opacity-70" />
          </button>
        ))}
        <input
          value={tagDraft}
          onChange={(event) => setTagDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              addTag();
            }
          }}
          onBlur={addTag}
          placeholder="Add tag"
          aria-label="Add tag"
          className="h-7 w-24 rounded-[var(--radius-chip)] bg-transparent px-1.5 text-[13px] outline-none focus:bg-[var(--color-whisper)]"
        />
      </div>
      <ColorDots swatches={swatches} value={note.color} size={14} onPick={(color) => void commit({ color })} />
      {full.messages && full.messages.length ? (
        <ol className="flex flex-col gap-2">
          {full.messages.map((message) => {
            const mine = message.author === "user";
            return (
              <li key={message.id} className={clsx("flex flex-col", mine ? "items-end" : "items-start")}>
                {!mine ? <span className="mb-0.5 px-1 text-[12px] text-[var(--color-ink-faint)]">{message.author}</span> : null}
                <div
                  className={clsx(
                    "max-w-[92%] rounded-[var(--radius-card)] px-3 py-2",
                    mine ? "bg-[var(--color-ink)] text-[var(--color-on-ink)] [&_.prose-note]:text-[var(--color-on-ink)]" : "bg-[var(--color-whisper)]",
                  )}
                >
                  <Body text={message.body} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div className={clsx("flex items-end gap-2 rounded-[var(--radius-card)] bg-[var(--color-whisper)]", inReader ? "px-2.5 py-1 [&_.cm-editor]:text-[13px]" : "px-3 py-2")}>
        <MarkdownEditor
          value={reply}
          onChange={(text) => replyBox.write(note.id, text)}
          onSubmit={sendReply}
          enterSends
          handle={replyEditor}
          placeholder="Reply"
          className="min-w-0 flex-1 py-0.5"
        />
        <AttachButton editor={replyEditor} />
        <IconButton label="Send" keys="Enter" onClick={sendReply} disabled={!reply.trim()} className="size-7">
          <CornerDownLeft size={14} strokeWidth={1.8} />
        </IconButton>
      </div>
    </div>
  );
}
