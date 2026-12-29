import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { FORM_ORDER } from '../lib/grammar.ts';
import type { SyncPoint } from '../lib/sync.ts';
import type { FormKey, Pos } from '../types.ts';

export type Mode = 'line' | 'table' | 'quiz' | 'write';
// grammar: a word-type chip on every word, and the words grouped into chunks with the verb bracket
export type GrammarStyle = 'plain' | 'grammar';
export type Theme = 'dark' | 'light';

export interface SavedWord {
  key: string; // lemma, lowercased
  text: string;
  lemma: string;
  gloss: string;
  pos: Pos;
}

interface State {
  slug: string;
  theme: Theme;
  mode: Mode;
  gstyle: GrammarStyle;
  hideTranslation: boolean; // the meaning below each word
  showLines: boolean; // the translation of the whole line
  writeEnglish: boolean; // write mode: the line in English below the field
  writeGlosses: boolean; // write mode: the meaning of each word, in the line's order
  learned: FormKey[];
  repeat: 0 | 1 | 2 | 3;
  speed: 0.7 | 0.8 | 0.9 | 1;
  pause: 0 | 2 | 5 | 10; // seconds to pause after each line
  syncs: Record<string, SyncPoint[]>; // per song slug: line time = video time pairs
  known: Record<string, SavedWord>;
  saved: Record<string, SavedWord>;
  favourites: string[]; // song slugs, the latest first; a slug may have no song any more
  shareName: string; // the last "Shared by" name
  set: (patch: Partial<Omit<State, 'set' | 'toggleWord' | 'toggleFavourite' | 'toggleForm'>>) => void;
  toggleWord: (list: 'known' | 'saved', word: SavedWord) => void;
  toggleFavourite: (slug: string) => void;
  toggleForm: (form: FormKey) => void;
}

export const useSettings = create<State>()(
  persist(
    (set) => ({
      slug: 'die-gedanken-sind-frei',
      theme: 'dark',
      mode: 'line',
      gstyle: 'plain',
      hideTranslation: false,
      showLines: true,
      writeEnglish: false,
      writeGlosses: false,
      learned: FORM_ORDER,
      repeat: 0,
      speed: 1,
      pause: 0,
      syncs: {},
      known: {},
      saved: {},
      favourites: [],
      shareName: '',
      set: (patch) => set(patch),
      toggleWord: (list, word) => set((s) => {
        const next = { ...s[list] };
        if (next[word.key]) delete next[word.key];
        else next[word.key] = word;
        return { [list]: next };
      }),
      toggleFavourite: (slug) => set((s) => ({
        favourites: s.favourites.includes(slug) ? s.favourites.filter((f) => f !== slug) : [slug, ...s.favourites],
      })),
      toggleForm: (form) => set((s) => ({
        learned: s.learned.includes(form) ? s.learned.filter((f) => f !== form) : [...s.learned, form],
      })),
    }),
    {
      name: 'lernenstein-settings',
      version: 5,
      // Stored data that isn't a list must not break the library.
      merge: (stored, current) => {
        const s = { ...current, ...(stored as Partial<State>) };
        return { ...s, favourites: Array.isArray(s.favourites) ? s.favourites : [] };
      },
      // v1 dropped the "slots" grammar style.
      migrate: (state, version) => {
        const s = state as Omit<State, 'gstyle'> & { gstyle: string; hideGrammar?: boolean };
        if (version < 1 && s.gstyle === 'slots') s.gstyle = 'color';
        // v2 enabled every form by default (the "forms I've learned" card is gone).
        if (version < 2) s.learned = FORM_ORDER;
        // v3 renamed the "chips" style and made chunks a part of it.
        if (version < 3 && s.gstyle === 'chips') s.gstyle = 'grammar';
        // v4 kept only plain and grammar, and dropped the "hide grammar" switch.
        if (version < 4 && (s.gstyle !== 'grammar' || s.hideGrammar)) s.gstyle = 'plain';
        // v5 gave the line translation its own switch; before, one switch hid both.
        if (version < 5) s.showLines = !s.hideTranslation;
        return s as State;
      },
    },
  ),
);

export const wordKey = (lemma: string) => lemma.toLowerCase();
