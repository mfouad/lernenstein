import { count, fitTitle, H, makePoster, MID, setFont, shorten, W } from './poster.ts';

// The quiz's score as a poster: an arcade scoreboard at night, next to write
// mode's sunny record (scoreImage.ts).
export type Answer = 'first' | 'later' | 'open'; // right on the first try, after a wrong pick, not answered yet

export interface QuizScore {
  title: string;
  by: string;
  points: number;
  best: number; // longest streak
  answers: Answer[]; // one per question, in the song's order
}

export const firstTries = (s: QuizScore) => s.answers.filter((a) => a === 'first').length;

export const quizText = (s: QuizScore) =>
  `${s.title}${s.by ? `, ${s.by}` : ''}: ${count(s.points, 'point')} in the quiz, ${firstTries(s)} of ${s.answers.length} right on the first try, best streak ${s.best}`;

export function quizCheer(s: QuizScore): string {
  const part = s.answers.length ? firstTries(s) / s.answers.length : 0;
  return part >= 1 ? 'Quizmeister!' : part >= 0.6 ? 'Stark!' : part >= 0.25 ? 'Läuft!' : "Los geht's!";
}

// The equalizer: a bar per question, 0 to 1 high. Each right first try in a row makes the next bar higher.
export function barHeights(answers: Answer[]): number[] {
  let run = 0;
  return answers.map((a) => {
    run = a === 'first' ? run + 1 : 0;
    return a === 'first' ? Math.min(1, 0.22 + run * 0.13) : a === 'later' ? 0.14 : 0;
  });
}

// The poster's own colours, the same in the light and the dark theme.
const C = { top: '#1B0B3B', bottom: '#070A1F', grid: '#FF3D9A', cyan: '#35E9FF', pink: '#FF4FA3', lime: '#C6FF4A', amber: '#FFB238', dim: '#3B3470', soft: '#B9B3E6', white: '#FFFFFF' };

export const quizImage = (s: QuizScore) => makePoster('lernenstein-quiz.png', (c) => {
  const text = (t: string, x: number, y: number, px: number, fill: string) => { setFont(c, px); c.fillStyle = fill; c.fillText(t, x, y); };
  const glow = (colour: string, blur: number, draw: () => void) => { c.save(); c.shadowColor = colour; c.shadowBlur = blur; draw(); c.restore(); };
  const bolt = (x: number, y: number, size: number, fill: string) => {
    c.beginPath();
    for (const [dx, dy] of [[0.12, -1], [-0.6, 0.15], [-0.08, 0.15], [-0.18, 1], [0.6, -0.2], [0.08, -0.2]]) c.lineTo(x + dx * size, y + dy * size);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };

  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, C.top);
  sky.addColorStop(1, C.bottom);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);

  // Stars above, a neon floor below the equalizer.
  for (let i = 0; i < 70; i++) {
    c.globalAlpha = 0.25 + ((i * 37) % 60) / 100;
    c.fillStyle = C.white;
    c.fillRect((i * 397) % W, (i * 211) % 860, i % 7 ? 3 : 6, i % 7 ? 3 : 6);
  }
  const floor = 960;
  c.strokeStyle = C.grid;
  c.lineWidth = 3;
  c.globalAlpha = 0.35;
  for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(MID + i * 62, floor); c.lineTo(MID + i * 210, H); c.stroke(); }
  for (let i = 1; i < 8; i++) { const y = floor + (H - floor) * (i / 8) ** 2; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.globalAlpha = 1;

  // Song and singer.
  const max = W - 160;
  // A title just too long for one row shrinks a little, rather than leave a word alone on the second.
  setFont(c, 84);
  const oneRow = Math.floor((84 * max) / c.measureText(s.title).width);
  const { rows, px } = fitTitle(c, s.title, max, oneRow >= 68 ? Math.min(oneRow, 84) : 84);
  let y = 150 - ((rows.length - 1) * px * 1.1) / 2 + px * 0.35;
  for (const row of rows) { text(row, MID, y, px, C.white); y += px * 1.1; }
  if (s.by) { setFont(c, 42); text(shorten(c, s.by, max), MID, 292, 42, C.soft); }

  // The points, in neon, between two bolts.
  const points = String(s.points);
  let size = 270;
  setFont(c, size);
  while (c.measureText(points).width > 620) setFont(c, size -= 10);
  const half = c.measureText(points).width / 2;
  glow(C.cyan, 60, () => { text(points, MID, 545, size, C.cyan); });
  text(points, MID, 545, size, C.white);
  glow(C.lime, 40, () => { bolt(MID - half - 95, 455, 80, C.lime); bolt(MID + half + 95, 455, 80, C.lime); });
  text(s.points === 1 ? 'POINT' : 'POINTS', MID, 620, 50, C.cyan);

  // The equalizer.
  const left = 80;
  const step = (W - 2 * left) / Math.max(s.answers.length, 1);
  const bar = Math.min(step * 0.72, 64);
  barHeights(s.answers).forEach((h, i) => {
    const colour = { first: C.lime, later: C.amber, open: C.dim }[s.answers[i]];
    const tall = Math.max(h * 250, 12);
    glow(colour, s.answers[i] === 'open' ? 0 : 18, () => {
      c.fillStyle = colour;
      c.beginPath();
      c.roundRect(left + step * i + (step - bar) / 2, floor - 14 - tall, bar, tall, Math.min(bar / 2, 8));
      c.fill();
    });
  });
  glow(C.pink, 30, () => { c.fillStyle = C.pink; c.fillRect(left, floor - 4, W - 2 * left, 6); });

  // Two score boxes.
  const box = (x: number, value: string, label: string, colour: string) => {
    c.beginPath();
    c.roundRect(x - 215, 1000, 430, 160, 28);
    c.fillStyle = C.bottom;
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = colour;
    glow(colour, 24, () => c.stroke());
    text(value, x, 1085, 76, C.white);
    text(label, x, 1135, 34, colour);
  };
  box(MID - 235, `${firstTries(s)}/${s.answers.length}`, 'right first try', C.lime);
  box(MID + 235, String(s.best), 'best streak', C.amber);

  // The cheer and the dare.
  setFont(c, 54);
  const cheer = `${quizCheer(s)} Can you beat me?`;
  const wide = c.measureText(cheer).width + 80;
  c.beginPath();
  c.roundRect(MID - wide / 2, 1192, wide, 84, 42);
  c.fillStyle = C.pink;
  c.fill();
  text(cheer, MID, 1253, 54, C.white);
  text('Lernenstein', MID, 1326, 38, C.white);
});
