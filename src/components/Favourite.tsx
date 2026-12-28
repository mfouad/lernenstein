import { Heart } from 'lucide-react';
import { useSettings } from '../store/settings.ts';
import type { LibraryItem } from '../types.ts';

// The favourites among these songs, the latest first. The list holds slugs
// only, so one whose song is gone is simply skipped (and is back if the song is).
export function favouritesOf(items: LibraryItem[], favourites: string[]): LibraryItem[] {
  const bySlug = new Map(items.map((i) => [i.slug, i]));
  return [...new Set(favourites)].flatMap((slug) => bySlug.get(slug) ?? []);
}

export function FavouriteButton({ item, className, size, children }: { item: LibraryItem; className: string; size: number; children?: React.ReactNode }) {
  const on = useSettings((s) => s.favourites.includes(item.slug));
  const toggle = useSettings((s) => s.toggleFavourite);
  return (
    <button type="button" aria-label={`Favourite ${item.title}`} aria-pressed={on} title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={() => toggle(item.slug)} className={className}>
      <Heart size={size} className={on ? 'text-bad' : ''} fill={on ? 'currentColor' : 'none'} />{children}
    </button>
  );
}
