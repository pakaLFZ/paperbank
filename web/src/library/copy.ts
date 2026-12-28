import { BANK, answers, bankStates, deviceInSentence, deviceName, retryBank, type Bank } from "../ui/banks";
import { reach } from "../ui/reach";
import { toast } from "../ui/toast";

export type Copied = { added: number; already: number; notes: number };

const PER_BUNDLE = 4;

/** A device a copy needs is connected now if it was not, and the window says so. */
async function need(bank: Bank): Promise<void> {
  const way = {
    answers: () => answers(bank),
    state: async () => (await bankStates()).find((each) => each.key === bank.key)?.state,
    connect: () => retryBank(bank.key),
  };
  if (!(await reach(way, () => toast(`Connecting to ${deviceInSentence(bank)}`)))) throw new Error(`${deviceName(bank)} is not connected`);
}

/**
 * Copy papers whole, with their notes, from one bank to another (GET /api/bundle there, POST /api/bundle here).
 * `from` is the bank on screen unless given. Papers the receiving bank holds already are left as they are there;
 * notes merge by id, so copying twice changes nothing.
 */
export async function copyPapers(ids: string[], to: Bank, onProgress: (done: number) => void, from: Bank | null = BANK): Promise<Copied> {
  if (!from) throw new Error("no library is open");
  await need(to);
  await need(from);
  const total: Copied = { added: 0, already: 0, notes: 0 };
  for (let start = 0; start < ids.length; start += PER_BUNDLE) {
    const part = ids.slice(start, start + PER_BUNDLE);
    const bundle = await fetch(`${from.server}/api/bundle?ids=${part.join(",")}`);
    if (!bundle.ok) throw new Error(`${deviceName(from)} could not bundle ${part.length} papers`);
    const sent = await fetch(`${to.server}/api/bundle`, { method: "POST", body: await bundle.arrayBuffer(), headers: { "Content-Type": "application/x-tar" } });
    const result = await sent.json();
    if (!sent.ok) throw new Error(result?.error?.missing ?? `${deviceName(to)} refused the papers`);
    total.added += result.added.length;
    total.already += result.already_here.length;
    total.notes += result.notes_added;
    onProgress(Math.min(start + PER_BUNDLE, ids.length));
  }
  return total;
}

/** The ids of every paper a bank holds. */
export async function paperIds(bank: Bank): Promise<string[]> {
  const reply = await fetch(`${bank.server}/api/library`);
  if (!reply.ok) throw new Error(`${deviceName(bank)} did not list its papers`);
  const found = (await reply.json()) as { papers: { id: string }[] };
  return found.papers.map((paper) => paper.id);
}

/** The papers `from` holds and `to` lacks. */
export async function lacking(from: Bank, to: Bank): Promise<string[]> {
  await need(from);
  await need(to);
  const [mine, theirs] = await Promise.all([paperIds(from), paperIds(to)]);
  const held = new Set(theirs);
  return mine.filter((id) => !held.has(id));
}

export function copiedText(copied: Copied, to: Bank): string {
  const parts = [`${copied.added} added to ${deviceInSentence(to)}`];
  if (copied.already) parts.push(`${copied.already} already there`);
  if (copied.notes) parts.push(`${copied.notes} notes merged`);
  return parts.join(", ");
}
