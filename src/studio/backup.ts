import { checkFile, type GlossFile } from '../ai/glosses.ts';
import { loadLibrary, serializeLibrary, type RawLibrary } from '../data/library.ts';
import { db, type CachedText } from '../sources/db.ts';
import { loadGlosses } from '../sources/glosses.ts';
import { useSettings, type SavedWord } from '../store/settings.ts';
import type { SyncPoint } from '../lib/sync.ts';
import type { LibraryItem } from '../types.ts';
import { saveFile } from './aiClient.ts';

// Everything the Studio has, in one file. It holds the fetched lyrics, so it is
// only for the person who made it and never goes in the repository.
export interface Backup {
  kind: 'lernenstein-backup';
  version: 1;
  createdAt: string;
  library: RawLibrary;
  texts: CachedText[]; // lyrics of the songs opened so far
  glosses: GlossFile[]; // AI meanings and line translations
  favourites: string[];
  syncs: Record<string, SyncPoint[]>;
  known: Record<string, SavedWord>;
  saved: Record<string, SavedWord>;
}

export async function makeBackup(items: LibraryItem[]): Promise<Backup> {
  const slugs = items.map((i) => i.slug);
  const [texts, glosses] = await Promise.all([db.texts.bulkGet(items.map((i) => (i.source === 'own' && i.lyricsUrl) || i.slug)), Promise.all(slugs.map(loadGlosses))]);
  const { favourites, syncs, known, saved } = useSettings.getState();
  return {
    kind: 'lernenstein-backup', version: 1, createdAt: new Date().toISOString(),
    library: serializeLibrary(items),
    texts: texts.filter((t) => t !== undefined).map(({ onDisk: _, ...t }) => t),
    glosses: glosses.filter((g) => g !== undefined),
    favourites, syncs, known, saved,
  };
}

export const backupName = (b: Backup) => `lernenstein-backup-${b.createdAt.slice(0, 10)}.json`;

const isText = (t: CachedText) => typeof t?.slug === 'string' && typeof t.url === 'string' && Array.isArray(t.lines) && t.lines.every((l) => typeof l?.text === 'string');

export const isBackup = (data: unknown): data is Backup => (data as Backup | null)?.kind === 'lernenstein-backup';

// Checks the whole file before anything is changed.
export function readBackup(data: Backup): { items: LibraryItem[]; backup: Backup } {
  if (data.version !== 1) throw new Error('This backup is from a newer version of the app');
  const items = loadLibrary(data.library);
  if (!items.length || !Array.isArray(data.texts) || !data.texts.every(isText) || !Array.isArray(data.glosses)) throw new Error('This backup is damaged');
  return { items, backup: { ...data, glosses: data.glosses.map(checkFile) } };
}

// Puts back all but the library itself, which the Studio holds. Favourites,
// sync points and words are added to the ones already here. Returns the songs
// whose AI file could not be written.
export async function restoreBackup(b: Backup): Promise<string[]> {
  await db.texts.bulkPut(b.texts);
  const now = useSettings.getState();
  now.set({
    favourites: [...new Set([...now.favourites, ...(b.favourites ?? [])])],
    syncs: { ...now.syncs, ...b.syncs },
    known: { ...now.known, ...b.known },
    saved: { ...now.saved, ...b.saved },
  });
  const failed: string[] = [];
  for (const file of b.glosses) await saveFile(file).catch(() => failed.push(file.slug));
  return failed;
}
