import { Lrc } from 'lrc-kit';
import { isLocal } from '../lib/route.ts';
import type { LibraryItem, RawLine } from '../types.ts';
import { db, type CachedText } from './db.ts';

// Lyrics someone typed or pasted. The text stays on this machine: the library
// entry only has "own:<id>" as its lyrics link, which is also the key here, so
// that a new slug doesn't lose them.
export const newOwnId = () => `own:${crypto.randomUUID()}`;
export const isOwn = (item: Pick<LibraryItem, 'source'>) => item.source === 'own';

// One line of lyrics per line, with or without LRC times ("[01:23.45] Text").
// Headings such as [Refrain] and tags such as [ar:…] are left out.
export function parseOwn(text: string): RawLine[] {
  const lines = text.split('\n').flatMap((raw): RawLine[] => {
    const line = raw.trim();
    const timed = Lrc.parse(line).lyrics;
    if (timed.length) return timed.map((l) => ({ time: l.timestamp, text: l.content.trim() }));
    return [{ time: null, text: /^\[[^\]]*\]$/.test(line) ? '' : line }];
  }).filter((l) => l.text);
  return lines.every((l) => l.time != null) ? lines.sort((a, b) => a.time! - b.time!) : lines;
}

export const stamp = (s: number) => {
  const c = Math.round(s * 100);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(c / 6000))}:${two(Math.floor(c / 100) % 60)}.${two(c % 100)}`;
};

export const ownText = (lines: RawLine[]) => lines.map((l) => (l.time == null ? l.text : `[${stamp(l.time)}] ${l.text}`)).join('\n');

// Whether two texts are the same in the Studio's text box, times included.
export function sameLyrics(a: RawLine[], b: RawLine[]): boolean {
  const tidy = (lines: RawLine[]) => ownText(parseOwn(ownText(lines)));
  return tidy(a) === tidy(b);
}

// Sets when a line starts. Lines that would now be out of order lose their time.
export const timeLine = (lines: RawLine[], index: number, time: number): RawLine[] =>
  lines.map((l, i) => {
    if (i === index) return { ...l, time };
    const clash = l.time != null && (i > index ? l.time <= time : l.time >= time);
    return clash ? { ...l, time: null } : l;
  });

export async function saveOwn(id: string, lines: RawLine[], from?: CachedText['from']) {
  await db.texts.put({ slug: id, url: id, source: 'own', synced: lines[0]?.time != null, lines, fetchedAt: new Date().toISOString(), ...(from && { from }) });
}

// Which of these own lyrics changed since they were last written to public/lyrics/.
export async function notOnDisk(ids: string[]): Promise<string[]> {
  return (await db.texts.bulkGet(ids)).flatMap((t) => (t?.lines.length && !t.onDisk ? [t.slug] : []));
}

const fileId = (id: string) => id.replace(/^own:/, '');

// `npm run dev` keeps a copy in public/lyrics/, which git ignores.
export async function writeOwn(id: string, title: string): Promise<void> {
  const t = await db.texts.get(id);
  if (!t?.lines.length) return;
  const body = JSON.stringify({ id: fileId(id), title, savedAt: t.fetchedAt, from: t.from, text: ownText(t.lines) });
  const res = await fetch('/api/own-lyrics', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Error ${res.status}`);
  // Changed in the meantime: that needs writing too.
  await db.texts.where('slug').equals(id).and((now) => now.fetchedAt === t.fetchedAt).modify({ onDisk: true });
}

// From this browser or, in `npm run dev`, from the file (another browser, or cleared storage).
export async function readOwn(id: string): Promise<CachedText | undefined> {
  const here = await db.texts.get(id);
  if (here || !id || !import.meta.env.DEV || !isLocal) return here;
  const file = await fetch(`/api/own-lyrics?id=${encodeURIComponent(fileId(id))}`).then((r) => r.json()).catch(() => null);
  if (typeof file?.text !== 'string') return undefined;
  const lines = parseOwn(file.text);
  const text: CachedText = { slug: id, url: id, source: 'own', synced: lines[0]?.time != null, lines, fetchedAt: file.savedAt, onDisk: true, ...(file.from && { from: file.from }) };
  await db.texts.put(text);
  return text;
}
