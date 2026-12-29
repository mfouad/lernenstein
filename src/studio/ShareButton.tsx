import * as Popover from '@radix-ui/react-popover';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { downloadJson } from '../lib/download.ts';
import { isLocal } from '../lib/route.ts';
import { MAX_NAME, cleanName, sharePath, usableSource } from '../lib/share.ts';
import { useSettings } from '../store/settings.ts';
import type { LibraryItem } from '../types.ts';
import { SharedBy } from '../components/SharedBy.tsx';
import { isLocalOnly, loadDraft, toJson, validate } from './draft.ts';

const field = 'h-9 w-full rounded-[10px] border border-line2 bg-surface2 px-2.5 text-sm text-ink outline-none focus:border-accent';

function whyNot(item: LibraryItem, blocked: boolean): string | null {
  if (blocked) return 'Fix the errors in this entry first.';
  if (item.source === 'static' && isLocalOnly(item)) return 'A "static" text is a file in the app, so a link can\'t carry it. Use an LRCLIB or Wikisource link as the source.';
  if (item.source === 'own') return 'Lyrics you typed in stay in this browser, so a link can\'t carry them. Use an LRCLIB or Wikisource link as the source.';
  if (!usableSource(item)) return 'Add a lyrics URL that matches the source first (an https link to LRCLIB, German Wikisource, or any page for "link").';
  return null;
}

interface Props { item: LibraryItem; blocked?: boolean; className: string; size?: number; text?: boolean }

// On this machine only: the library to ship, as data/library.json.
function ExportButton() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(id);
  }, [done]);
  const download = () => {
    const items = loadDraft();
    if (validate(items).some((p) => p.fatal)) { alert('The library has errors. Fix the entries with a red icon in the Studio first.'); return; }
    downloadJson('library.json', toJson(items));
    setDone(true);
  };
  return (
    <button type="button" onClick={download} className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 font-semibold text-ink">
      {done ? <><Check size={15} />Downloaded</> : <><Download size={15} />Export library.json</>}
    </button>
  );
}

// Shares an entry as a link that carries it. Needed for the visitor's own songs; built-in
// ones have a permalink (CopyLink). On this machine it also exports the library.
export function ShareButton({ item, blocked = false, className, size = 15, text }: Props) {
  const label = `Share ${item.title}`;
  const { shareName, syncs, set } = useSettings();
  const [copied, setCopied] = useState('');
  const problem = whyNot(item, blocked || !item.title.trim());
  // The sync points the player uses here: the ones set on this device, or the entry's own.
  const url = problem ? '' : location.origin + sharePath({ item: { ...item, sync: syncs[item.slug] ?? item.sync }, sharedBy: shareName });
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(url); } catch { prompt('Copy this link:', url); }
  };
  const name = cleanName(shareName);
  return (
    <Popover.Root onOpenChange={() => setCopied('')}>
      <Popover.Trigger className={className} aria-label={label} title={label}><Share2 size={size} />{text && 'Share'}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} aria-label="Share this song"
          className="z-50 grid w-[min(400px,calc(100vw-24px))] gap-3 rounded-2xl border border-line2 bg-surface p-4 text-sm text-ink shadow-2xl">
          {problem ? <p className="m-0 text-muted">{problem}</p> : (
            <>
              <label className="grid gap-1">
                <span className="font-semibold">Your name or X handle <span className="font-normal text-muted">(optional)</span></span>
                <input className={field} value={shareName} placeholder="Name or @handle" maxLength={MAX_NAME + 20} onChange={(e) => set({ shareName: e.target.value })} />
                {name && <span className="text-xs text-muted">They will see “<SharedBy name={name} />”</span>}
              </label>
              <label className="grid gap-1">
                <span className="font-semibold">Link</span>
                <input className={`${field} font-mono text-xs`} readOnly value={url} onFocus={(e) => e.target.select()} />
              </label>
              <button type="button" onClick={copy} className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-accent font-bold text-on">
                {copied === url ? <><Check size={15} />Copied</> : <><Copy size={15} />Copy link</>}
              </button>
              <p className="m-0 text-xs text-muted">The link holds the song's details and links, not the lyrics.</p>
              {isLocal && <p className="m-0 text-xs text-en">This link starts with {location.origin}, so it only opens on this computer. To send it to someone, replace that part with your site's address.</p>}
            </>
          )}
          {isLocal && <div className="grid border-t border-line pt-3"><ExportButton /></div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
