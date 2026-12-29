import { Flag } from 'lucide-react';
import { isLocalOnly } from '../studio/draft.ts';
import type { LibraryItem } from '../types.ts';

export const VIDEO_RULE = 'Only YouTube videos uploaded by the artist or the licence holder are accepted, so that the views and any ad income go to them.';

// A prefilled issue in the project's repository; the reader sends it there.
export function reportUrl(item?: Pick<LibraryItem, 'slug' | 'title' | 'by'>): string {
  const query = new URLSearchParams({
    title: `Copyright: ${item ? `${item.title} (${item.by || 'unknown'})` : ''}`,
    body: [
      `Song: ${item ? `${location.origin}/songs/${item.slug}` : ''}`,
      'What is concerned (video, lyrics, translation):',
      'Who holds the rights:',
      'What should happen (remove it, use another video, …):',
      '', '(This report is public. Please leave out private details.)',
    ].join('\n'),
  });
  return `https://github.com/mfouad/lernenstein/issues/new?${query}`;
}

export function ReportLink({ item, className = '' }: { item?: LibraryItem; className?: string }) {
  if (item && isLocalOnly(item)) return null; // the visitor's own entry, not on the site
  return (
    <a href={reportUrl(item)} target="_blank" rel="noopener noreferrer" title="Opens a report on GitHub"
      className={`inline-flex items-center gap-1.5 text-accent underline ${className}`}><Flag size={14} aria-hidden />Report a copyright violation</a>
  );
}

export const RightsNote = ({ item }: { item?: LibraryItem }) => (
  <div className="grid gap-2 text-xs text-muted">
    <p className="m-0">{VIDEO_RULE}</p>
    <ReportLink item={item} className="w-fit" />
  </div>
);

// Instead of the lyrics, when there are none to show.
export const noLyrics = (item: LibraryItem) => (item.source === 'own'
  ? 'The lyrics of this song can\'t be shown here yet. You can still watch the video.'
  : "The lyrics source is unavailable and this song isn't cached on this device yet.");
