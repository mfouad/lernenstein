import { count, fitTitle, H, makePoster, MID, setFont, shorten, W } from './poster.ts';

// Write mode's score as a poster: a record on a sunburst.
export interface Score {
  title: string;
  by: string;
  lines: number;
  allLines: number;
  words: number;
}

export const scoreText = (s: Score) =>
  `${s.title}${s.by ? `, ${s.by}` : ''}: ${s.lines} of ${count(s.allLines, 'line')} right, ${count(s.words, 'word')} written from memory`;

export function cheer({ lines, allLines }: Score): string {
  const part = allLines ? lines / allLines : 0;
  return part >= 1 ? 'Perfekt!' : part >= 0.6 ? 'Super!' : part >= 0.25 ? 'Weiter so!' : "Los geht's!";
}

// The colours are the poster's own, the same in the light and the dark theme.
const C = { sun: '#FFC629', ray: '#FFD65E', ink: '#2A1458', groove: '#4A2F86', pink: '#E8306F', teal: '#00756F', mint: '#3DDBB4', blue: '#3E7BFA', white: '#FFFFFF' };
const DISC = { y: 775, r: 285 };

export const scoreImage = (s: Score) => makePoster('lernenstein-score.png', (c) => {
  const font = (px: number) => setFont(c, px);
  const text = (t: string, x: number, y: number, px: number, fill: string) => { font(px); c.fillStyle = fill; c.fillText(t, x, y); };
  const circle = (x: number, y: number, r: number, fill: string) => { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fillStyle = fill; c.fill(); };
  const pill = (x: number, y: number, w: number, h: number, fill: string) => { c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.fillStyle = fill; c.fill(); };

  // Sunburst behind the record.
  c.fillStyle = C.sun;
  c.fillRect(0, 0, W, H);
  c.fillStyle = C.ray;
  const rays = 16;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * 2 * Math.PI;
    c.beginPath();
    c.moveTo(MID, DISC.y);
    c.arc(MID, DISC.y, H, a, a + Math.PI / rays);
    c.fill();
  }

  // Confetti and notes down the sides, clear of the text.
  const note = (x: number, y: number, size: number, tilt: number, fill: string) => {
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(size, size);
    c.fillStyle = c.strokeStyle = fill;
    c.beginPath();
    c.ellipse(0, 0, 20, 15, -0.35, 0, 2 * Math.PI);
    c.fill();
    c.lineWidth = 8;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(16, -4);
    c.lineTo(16, -76);
    c.quadraticCurveTo(24, -52, 46, -44);
    c.stroke();
    c.restore();
  };
  note(105, 640, 1.5, -0.25, C.pink);
  note(955, 985, 1.5, 0.2, C.blue);
  note(120, 1010, 1.1, 0.15, C.teal);
  for (const [x, y, r, fill] of [[60, 455, 16, C.blue], [215, 480, 10, C.white], [1005, 720, 18, C.pink], [60, 800, 20, C.mint], [925, 835, 11, C.white], [215, 1090, 14, C.pink], [865, 1085, 12, C.teal], [60, 1180, 12, C.white], [1015, 1170, 18, C.mint]] as const) circle(x, y, r, fill);

  // Title, at most two rows if it can be, and the singer.
  const max = W - 140;
  const { rows, px } = fitTitle(c, s.title, max, 112);
  const gap = px * 1.1;
  let y = 215 - ((rows.length - 1) * gap) / 2 + px * 0.35;
  for (const row of rows) { text(row, MID, y, px, C.ink); y += gap; }
  if (s.by) {
    font(44);
    const by = shorten(c, s.by, max - 80);
    pill(MID, 385, c.measureText(by).width + 72, 76, C.ink);
    text(by, MID, 400, 44, C.white);
  }

  // The record: its rim fills up with the lines that are right.
  circle(MID, DISC.y, DISC.r + 40, C.white);
  const part = s.allLines ? s.lines / s.allLines : 0;
  if (part > 0) {
    c.beginPath();
    c.arc(MID, DISC.y, DISC.r + 20, -Math.PI / 2, -Math.PI / 2 + part * 2 * Math.PI);
    c.strokeStyle = C.pink;
    c.lineWidth = 40;
    c.lineCap = part < 1 ? 'round' : 'butt';
    c.stroke();
  }
  circle(MID, DISC.y, DISC.r, C.ink);
  c.strokeStyle = C.groove;
  c.lineWidth = 4;
  for (const r of [215, 238, 261]) { c.beginPath(); c.arc(MID, DISC.y, r, 0, 2 * Math.PI); c.stroke(); }
  circle(MID, DISC.y, 190, C.pink);
  text(String(s.lines), MID, DISC.y + 38, 190, C.white);
  text(`of ${count(s.allLines, 'line')}`, MID, DISC.y + 98, 46, C.white);

  // A sticker on the record's shoulder.
  c.save();
  c.translate(825, 545);
  c.rotate(0.16);
  font(56);
  pill(0, 0, c.measureText(cheer(s)).width + 80, 104, C.blue);
  text(cheer(s), 0, 20, 56, C.white);
  c.restore();

  font(50);
  const words = `${count(s.words, 'word')} from memory`;
  pill(MID, 1190, c.measureText(words).width + 100, 104, C.teal);
  text(words, MID, 1208, 50, C.white);
  text('Lernenstein', MID, 1305, 46, C.ink);
});
