import { Check, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { songPath } from '../lib/route.ts';
import { usePlayback } from '../store/playback.ts';
import { useSettings } from '../store/settings.ts';

// Copies a link to the open song, mode and line, or to `path` when given.
export function CopyLink({ className, size, children, path, label = 'Copy a link to this line' }: { className: string; size: number; children?: React.ReactNode; path?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = async () => {
    const url = location.origin + (path ?? songPath(useSettings.getState(), usePlayback.getState().active));
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { prompt('Copy this link:', url); }
  };
  return (
    <button type="button" onClick={copy} aria-label={copied ? 'Link copied' : label} title={label} className={className}>
      {copied ? <Check size={size} className="text-good" /> : <Link2 size={size} />}{children}
    </button>
  );
}
