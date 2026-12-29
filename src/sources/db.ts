import Dexie, { type EntityTable } from 'dexie';
import type { GlossFile } from '../ai/glosses.ts';
import type { AnalyzedSong, LibraryItem, RawLine } from '../types.ts';

// Everything here lives on the user's device only.
export interface CachedText {
  slug: string;
  url: string;
  source: 'lrclib' | 'wikisource' | 'own';
  synced: boolean;
  lines: RawLine[];
  fetchedAt: string;
  onDisk?: true; // own lyrics: in public/lyrics/ since the last change
  from?: Pick<LibraryItem, 'source' | 'lyricsUrl'>; // own lyrics: the ones they were copied from
}

export interface CachedAnalysis {
  slug: string;
  version: number;
  song: AnalyzedSong;
}

export interface CachedTranslation {
  key: string; // the German line
  text: string;
}

// The Wiktionary dictionary as downloaded (raw JSON text; parsed on load).
export interface CachedDict {
  id: string;
  version: string;
  text: string;
}

export const db = new Dexie('lernenstein') as Dexie & {
  texts: EntityTable<CachedText, 'slug'>;
  analyses: EntityTable<CachedAnalysis, 'slug'>;
  translations: EntityTable<CachedTranslation, 'key'>;
  dict: EntityTable<CachedDict, 'id'>;
  glosses: EntityTable<GlossFile, 'slug'>; // offline copies of public/glosses/ (see glosses.ts)
};

db.version(1).stores({
  texts: 'slug',
  analyses: 'slug',
  translations: 'key',
});
db.version(2).stores({ dict: 'id' });
db.version(3).stores({ glosses: 'slug' });

// Ask the browser not to evict the cache under storage pressure.
export async function persistStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported: the cache still works, it just may be evicted.
  }
}
