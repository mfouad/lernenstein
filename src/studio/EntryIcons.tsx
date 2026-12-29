import { CaptionsOff, HardDriveDownload, Link2Off, NotebookPen, PencilLine, Type, VideoOff, type LucideIcon } from 'lucide-react';
import type { Problem } from './draft.ts';

type Kind = Problem['kind'] | 'unsaved' | 'notOnDisk';
// Problems first, then what still needs saving.
const ICONS: Record<Kind, [icon: LucideIcon, name: string]> = {
  title: [Type, 'Title missing'],
  lyrics: [CaptionsOff, 'Lyrics missing'],
  video: [VideoOff, 'Video missing'],
  slug: [Link2Off, 'Slug wrong'],
  ownLyrics: [NotebookPen, 'Your own lyrics'], // a fact, so only in the open entry
  unsaved: [PencilLine, 'Not saved to the project'],
  notOnDisk: [HardDriveDownload, 'Lyrics not saved to the project folder'],
};
const KINDS = (Object.keys(ICONS) as Kind[]).filter((kind) => kind !== 'ownLyrics');

const colour = (kind: Kind, fatal = false) => (fatal ? 'text-bad' : kind === 'ownLyrics' ? 'text-muted' : kind === 'unsaved' || kind === 'notOnDisk' ? 'text-accent' : 'text-en');

export interface Mark { kind: Kind; message: string; fatal?: boolean }
export const UNSAVED: Mark = { kind: 'unsaved', message: 'click “Save to project”' };
export const NOT_ON_DISK: Mark = { kind: 'notOnDisk', message: 'the text is only in this browser. Is “npm run dev” still running?' };

// One icon for each kind; the details are in its tooltip.
export function EntryIcons({ marks }: { marks: Mark[] }) {
  return KINDS.map((kind) => {
    const these = marks.filter((m) => m.kind === kind);
    if (!these.length) return null;
    const [Icon, name] = ICONS[kind];
    const text = these.map((m) => m.message).join('\n');
    return <span key={kind} role="img" aria-label={`${name}: ${text}`} title={`${name}: ${text}`} className={`shrink-0 ${colour(kind, these.some((m) => m.fatal))}`}><Icon size={16} aria-hidden /></span>;
  });
}

// What the icons in the list mean; only those that are there.
export function IconLegend({ marks }: { marks: Mark[] }) {
  const shown = KINDS.filter((kind) => marks.some((m) => m.kind === kind));
  if (!shown.length) return null;
  return (
    <ul aria-label="What the icons mean" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
      {shown.map((kind) => {
        const [Icon, name] = ICONS[kind];
        return <li key={kind} className="flex items-center gap-1.5"><Icon size={14} className={colour(kind)} aria-hidden />{name}</li>;
      })}
    </ul>
  );
}

// The problems of the open entry in words, with the same icons.
export function ProblemList({ problems }: { problems: Problem[] }) {
  return (
    <ul className="mb-4 mt-0 grid list-none gap-1 p-0 text-sm">
      {problems.map((p) => {
        const [Icon] = ICONS[p.kind];
        return <li key={p.message} className={`flex items-center gap-2 ${colour(p.kind, p.fatal)}`}><Icon size={16} className="shrink-0" aria-hidden />{p.message}{p.fatal && ' (fix this before saving)'}</li>;
      })}
    </ul>
  );
}
