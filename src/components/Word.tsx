import { BookmarkPlus, Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { shortGloss } from '../lib/gloss.ts';
import { POS_INFO } from '../lib/grammar.ts';
import { useSettings, wordKey, type SavedWord } from '../store/settings.ts';
import type { Pos, Token } from '../types.ts';

// Keep their chip even when their forms (adjective endings…) aren't learned yet.
const ALWAYS_CHIP: Pos[] = ['ADJ', 'X'];

// A hidden (quiz) word with `hint` shows just its gloss, in the gloss's place under the gap.
export function Word({ token, size, blank, hint }: { token: Token; size: 'lg' | 'sm'; blank?: boolean; hint?: boolean }) {
  const s = useSettings();
  const key = wordKey(token.lemma);
  const known = !!s.known[key];
  const saved = !!s.saved[key];
  const learnedForms = token.forms.filter((f) => s.learned.includes(f));
  const chip = s.gstyle === 'grammar' && (!token.forms.length || learnedForms.length > 0 || ALWAYS_CHIP.includes(token.pos));
  const word: SavedWord = { key, text: token.text, lemma: token.lemma, gloss: token.gloss, pos: token.pos };

  const style = {
    '--c': `var(--pos-${token.pos})`,
  } as CSSProperties;
  const big = size === 'lg';
  const gloss = token.gloss ? shortGloss(token.gloss, token.pos) : '—';
  const hinted = !!blank && !!hint;

  return (
    <span
      tabIndex={0}
      style={style}
      className={`group relative inline-flex flex-col items-start rounded-xl outline-none ${blank ? 'pointer-events-none [&>*]:invisible' : ''} hover:bg-surface2 focus-visible:bg-surface2 ${big ? 'gap-[0.12em] -m-2 p-2' : 'gap-0.5 -m-1 p-1'}`}
    >
        {chip && (
          <span className="rounded-full bg-(--c) px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide text-on">{POS_INFO[token.pos].abbr}</span>
        )}
        <span
          className={`font-extrabold tracking-tight leading-none ${big ? 'text-(length:--word-size,3.75rem)' : 'text-xl'}`}
        >
          {token.text}
        </span>
        {(!s.hideTranslation || hinted) && (
          <span className={`${hinted ? '!visible ' : ''}font-semibold ${big ? 'text-[max(1.1rem,0.5em)]' : 'text-base'} text-en`}>{gloss}</span>
        )}
        {blank && <span data-testid="quiz-blank" aria-label="Hidden word" className="!visible absolute inset-x-2 bottom-1 h-1 rounded-full border-b-4 border-dashed border-accent" />}
        {(known || saved) && (
          <span className="absolute -right-1 -top-1 flex gap-0.5 group-hover:opacity-0">
            {saved && <span className="size-2 rounded-full bg-en" />}
            {known && <span className="size-2 rounded-full bg-good" />}
          </span>
        )}
        {big && (
          <span className="absolute -right-4 -top-4 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            <ActionButton label="Save to flashcards" on={saved} onClick={() => s.toggleWord('saved', word)} tone="en"><BookmarkPlus size={15} /></ActionButton>
            <ActionButton label="Mark as known" on={known} onClick={() => s.toggleWord('known', word)} tone="good"><Check size={15} strokeWidth={2.6} /></ActionButton>
          </span>
        )}
    </span>
  );
}

function ActionButton({ label, on, onClick, tone, children }: { label: string; on: boolean; onClick: () => void; tone: 'en' | 'good'; children: React.ReactNode }) {
  const onCls = tone === 'en' ? 'border-en text-en' : 'border-good text-good';
  return (
    <button type="button" aria-label={label} aria-pressed={on} title={label} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`grid size-8 place-items-center rounded-full border bg-surface ${on ? onCls : 'border-line2 text-ink'} cursor-pointer`}>
      {children}
    </button>
  );
}
