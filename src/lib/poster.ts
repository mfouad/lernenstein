// What the score posters (write mode's and the quiz's) share. The picture shown
// in the popup is the PNG that gets shared: no web page can hand a picture to
// Facebook or Instagram directly, so it goes through the device's share menu or
// a download. Title, singer and numbers only: never lyrics.

// Instagram's portrait format (4:5).
export const W = 1080;
export const H = 1350;
export const MID = W / 2;
const FONT = 'Digits, Inter, system-ui, sans-serif';

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const setFont = (c: CanvasRenderingContext2D, px: number) => { c.font = `800 ${px}px ${FONT}`; };

export async function makePoster(name: string, draw: (c: CanvasRenderingContext2D) => void): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) return null;
  // Offline the web fonts can't load: the system font does then.
  await Promise.allSettled([document.fonts.load('800 40px Inter'), document.fonts.load('700 40px Digits', '0')]);
  c.textAlign = 'center';
  draw(c);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  return blob && new File([blob], name, { type: 'image/png' });
}

// Breaks text into rows that fit the width.
export function wrapText(text: string, fits: (row: string) => boolean): string[] {
  const rows: string[] = [];
  for (const word of text.split(/\s+/)) {
    const row = rows.length ? `${rows[rows.length - 1]} ${word}` : word;
    if (rows.length && fits(row)) rows[rows.length - 1] = row; else rows.push(word);
  }
  return rows;
}

// The title in the largest size, from `px` down, that takes at most two rows if it can.
export function fitTitle(c: CanvasRenderingContext2D, title: string, max: number, px: number): { rows: string[]; px: number } {
  const rowsAt = () => { setFont(c, px); return wrapText(title, (row) => c.measureText(row).width <= max); };
  let rows = rowsAt();
  while (px > 44 && (rows.length > 2 || rows.some((r) => c.measureText(r).width > max))) { px -= 4; rows = rowsAt(); }
  return { rows, px };
}

// Cuts text to the width, in the font that is set.
export function shorten(c: CanvasRenderingContext2D, text: string, max: number): string {
  while (text.length > 1 && c.measureText(text).width > max) text = `${text.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  return text;
}
