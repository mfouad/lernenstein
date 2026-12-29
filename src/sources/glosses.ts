import type { GlossFile } from '../ai/glosses.ts';
import { db } from './db.ts';

// The meanings saved for a song in public/glosses/, if it has any. The copy on
// the device is only for when there is no connection.
export async function loadGlosses(slug: string): Promise<GlossFile | undefined> {
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.BASE_URL}glosses/${slug}.json`);
    if (res.status >= 500) throw new Error(res.statusText);
  } catch {
    return db.glosses.get(slug).catch(() => undefined);
  }
  // A song without a file gets the app's start page instead, not a 404.
  const file: GlossFile | undefined = res.ok ? await res.json().catch(() => undefined) : undefined;
  try {
    if (file) await db.glosses.put(file); else await db.glosses.delete(slug);
  } catch { /* no storage: only the offline copy is missing */ }
  return file;
}
