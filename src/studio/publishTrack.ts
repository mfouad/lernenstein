// What the Studio sends to scripts/lrclibServer.ts, and from there to LRCLIB.
export interface Track { trackName: string; artistName: string; albumName: string; duration: number; plainLyrics: string; syncedLyrics: string }

export const PUBLISH_API = '/api/lrclib';

// "3:45" or "225" as seconds.
export function seconds(text: string): number | null {
  const m = text.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m || (m[1] && Number(m[2]) >= 60)) return null;
  const s = Number(m[1] ?? 0) * 60 + Number(m[2]);
  return s >= 1 && s <= 3600 ? s : null;
}
export const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
