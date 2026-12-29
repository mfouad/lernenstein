import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Sparkles, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AiTask } from '../ai/events.ts';
import { fileText, fromFile, linesToAsk, toFile, wordsToAsk, type SongGlosses } from '../ai/glosses.ts';
import { downloadJson } from '../lib/download.ts';
import { loadText } from '../sources/fetchText.ts';
import { loadGlosses } from '../sources/glosses.ts';
import type { LibraryItem, RawLine } from '../types.ts';
import { AiCall, newCall, onCallEvent, type Call } from './AiCall.tsx';
import { AiResults } from './AiResults.tsx';
import { SongLevel } from './SongLevel.tsx';
import { AI_API, callAi, deleteFile, saveFile } from './aiClient.ts';

const btn = 'flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink disabled:cursor-default disabled:opacity-40';
const select = 'h-9 min-w-0 rounded-[10px] border border-line2 bg-surface2 px-2.5 text-sm text-ink';

interface Model { id: string; price: string; efforts: string[] } // efforts: lowest first

// Asks a language model for the meaning of every word in the song and, in a
// request of its own, for line translations and levels. All are saved in the project, in
// public/glosses/, and go online with the next deploy.
// Only in `npm run dev`: the published site has no key.
export function AiGlosses({ item }: { item: LibraryItem }) {
  const queries = useQueryClient();
  const [models, setModels] = useState<Model[]>([]);
  const [ready, setReady] = useState(true);
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState(''); // '' = the model's lowest
  const [saved, setSaved] = useState<SongGlosses | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [calls, setCalls] = useState<Partial<Record<AiTask, Call>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  const stop = useRef<AbortController>(undefined);
  const efforts = models.find((m) => m.id === model)?.efforts ?? [];

  useEffect(() => {
    fetch(AI_API).then((r) => r.json()).then((d: { ready: boolean; models: Model[]; preferred: string }) => {
      setReady(d.ready);
      setModels(d.models);
      setModel(d.preferred);
    }).catch(() => setReady(false));
  }, []);
  useEffect(() => {
    let current = true;
    setMsg('');
    setCalls({});
    setSaved(null);
    loadGlosses(item.slug).then(async (file) => {
      const texts = file ? (await loadText(item)).lines.map((l) => l.text) : [];
      if (current) { setLines(texts); setSaved(file ? fromFile(file, texts) : null); }
    }).catch(() => {});
    return () => { current = false; };
  }, [item.slug, item.lyricsUrl]);

  // The lyrics as they are now in the box above. With another number of lines the
  // app can't tell which translation belongs where, and shows none.
  const { data: now } = useQuery<{ lines: RawLine[] }>({ queryKey: ['lyrics', `${item.source} ${item.lyricsUrl ?? ''}`], queryFn: skipToken });
  const count = now?.lines.length ? linesToAsk(now.lines.map((l) => l.text)).length : 0;
  const outdated = !busy && !!saved?.translations && count > 0 && saved.translations.length !== count;

  const refresh = () => queries.removeQueries({ queryKey: ['analysis', item.slug] }); // analysed again when it opens

  const run = async <T,>(task: AiTask, texts: string[], signal: AbortSignal): Promise<T> => {
    const update = (change: (c: Call) => Call) => setCalls((all) => (all[task] ? { ...all, [task]: change(all[task]) } : all));
    setCalls((all) => ({ ...all, [task]: task === 'words' ? newCall('Word meanings', 'words') : newCall('Line translations', 'lines') }));
    try {
      return await callAi<T>({ task, model, effort: effort || undefined, lines: texts }, (event) => update((c) => onCallEvent(c, event)), signal);
    } catch (err) {
      const error = signal.aborted ? 'Stopped' : err instanceof Error ? err.message : String(err);
      update((c) => onCallEvent(c, { type: 'error', error }));
      throw new Error(error);
    }
  };

  const ask = async () => {
    const { signal } = (stop.current = new AbortController());
    setBusy(true);
    setFailed(false);
    setMsg('');
    setCalls({});
    try {
      const texts = (await loadText(item)).lines.map((l) => l.text);
      // The words are what counts: without the translations they are saved all the same.
      const [answer, extra] = await Promise.all([
        run<{ words: SongGlosses['words']; missing: string[] }>('words', texts, signal),
        run<Pick<SongGlosses, 'translations' | 'levels' | 'reasons'>>('translations', texts, signal).catch(() => null),
      ]);
      // If only the translations failed, the ones from last time stay, with their levels.
      const { translations, levels, reasons } = extra ?? saved ?? {};
      const glosses: SongGlosses = { slug: item.slug, model, words: answer.words, ...(translations && { translations }), ...(levels && { levels }), ...(reasons && { reasons }) };
      setLines(texts);
      setSaved(glosses); // shown and ready to download, even if it can't be written
      const path = await saveFile(toFile(glosses));
      refresh();
      const all = wordsToAsk(texts).length;
      setMsg([
        `Saved ${all - answer.missing.length} of ${all} words${extra ? ' and the line translations' : ''} to ${path}.`,
        answer.missing.length > 0 && 'The dictionary covers the rest.',
        !extra && 'The line translations failed.',
      ].filter(Boolean).join(' '));
    } catch (err) {
      setFailed(true);
      setMsg(`Nothing new saved in the project: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await deleteFile(item.slug);
      setSaved(null);
      refresh();
      setFailed(false);
      setMsg('Removed. The song uses the dictionary again.');
    } catch (err) {
      setFailed(true);
      setMsg(`Not removed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const download = () => downloadJson(`${item.slug}.json`, fileText(toFile(saved!)));

  return (
    <div>
      <h2 className="mb-2 mt-0 text-lg font-bold">AI meanings <span className="text-sm font-normal text-muted">(once the song is right)</span></h2>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Model" title="Price per million tokens, in / out" value={model} onChange={(e) => { setModel(e.target.value); setEffort(''); }} disabled={busy} className={`${select} flex-1`}>
          {models.map((m) => <option key={m.id} value={m.id}>{m.id}{m.price && ` (${m.price})`}</option>)}
        </select>
        {efforts.length > 0 && (
          <select aria-label="Thinking effort" title="More thinking is slower and costs more" value={effort || efforts[0]} onChange={(e) => setEffort(e.target.value)} disabled={busy} className={select}>
            {efforts.map((e) => <option key={e} value={e}>Effort: {e}</option>)}
          </select>
        )}
        {busy
          ? <button type="button" className={btn} onClick={() => stop.current?.abort()}><Square size={13} fill="currentColor" />Stop</button>
          : <button type="button" className={btn} onClick={ask} disabled={!ready || !model || !item.lyricsUrl}><Sparkles size={15} />{saved ? 'Get again' : 'Get meanings'}</button>}
        {saved && <button type="button" className={btn} onClick={download} disabled={busy} title={`The same file as public/glosses/${item.slug}.json`}><Download size={15} />Download</button>}
        {saved && <button type="button" className={btn} onClick={remove} disabled={busy}><Trash2 size={15} />Remove</button>}
      </div>
      {!ready && <p className="mb-0 mt-2 text-xs text-muted">Add OPENROUTER_API_KEY to <code>.env</code> (see <code>.env.example</code>) and restart <code>npm run dev</code>.</p>}
      <p role="status" className={`mb-0 mt-2 text-xs ${failed ? 'text-bad' : 'text-muted'}`}>
        {msg || (busy ? 'Asking the model…' : saved ? `Saved in public/glosses/${item.slug}.json.` : 'Sends the lyrics to the model through OpenRouter and saves the meanings, translations and line levels in the project.')}
      </p>
      {outdated && (
        <p role="alert" className="mb-0 mt-2 text-sm font-semibold text-en">
          The lyrics have changed since (now {count} different lines, {saved.translations!.length} translations), so the app hides the line translations. Click “Get again” to update them.
        </p>
      )}
      {(calls.words || calls.translations) && (
        <div className="mt-3 grid items-start gap-3 md:grid-cols-2">
          {calls.words && <AiCall call={calls.words} />}
          {calls.translations && <AiCall call={calls.translations} />}
        </div>
      )}
      {saved?.levels && <SongLevel levels={saved.levels} />}
      {saved && lines.length > 0 && <AiResults glosses={saved} lines={lines} />}
    </div>
  );
}
