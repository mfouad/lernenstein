import { create } from 'zustand';

// How a line was written in write mode: alone, with some help, or shown whole.
export type Written = 'own' | 'helped' | 'shown';

// Session-only playback state (not persisted).
interface Playback {
  active: number;
  time: number;
  playing: boolean;
  pass: number; // repeat pass of the current line, 0-based
  seekTo: number | null; // a pending seek for the player
  startAt: number | null; // the line time a link opened the song at: play starts there
  solved: Record<number, true>; // quiz lines answered right
  missed: Record<number, true>; // quiz lines that got a wrong pick
  hints: Record<number, true>; // quiz lines whose hidden word shows its gloss
  score: number;
  streak: number; // clean answers in a row
  pop: { id: number; points: number } | null; // the latest award, for the score animation
  best: number; // longest streak this game
  finished: boolean; // the quiz's last line is answered: show the summary
  written: Record<number, Written>; // write mode: the lines done so far
  playUntil: number | null; // "play verses" in quiz and write mode: pause at this line time
  restart: boolean; // play from the seek that is pending
  goTo: (index: number, time: number | null) => void;
  set: (patch: Partial<Omit<Playback, 'set' | 'goTo'>>) => void;
}

// A fresh game, for the quiz and for write mode.
export const QUIZ_RESET = { solved: {}, missed: {}, hints: {}, score: 0, streak: 0, best: 0, pop: null, finished: false, written: {} } as const;

export const usePlayback = create<Playback>((set) => ({
  active: 0,
  time: 0,
  playing: false,
  pass: 0,
  seekTo: null,
  startAt: null,
  ...QUIZ_RESET,
  playUntil: null,
  restart: false,
  goTo: (index, time) => set({ active: index, pass: 0, seekTo: time }),
  set: (patch) => set(patch),
}));
