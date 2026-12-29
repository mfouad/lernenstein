import { Pause, Play, Trash2, Undo2, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import YouTube, { type YouTubeEvent, type YouTubePlayer } from 'react-youtube';
import { lineToVideo, videoToLine, type SyncPoint } from '../lib/sync.ts';
import { stamp, timeLine } from '../sources/ownLyrics.ts';
import type { RawLine } from '../types.ts';

const btn = 'flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line2 bg-surface2 px-3 text-[13px] font-semibold text-ink disabled:cursor-default disabled:opacity-40';
const small = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border border-line2 bg-surface2 font-mono text-ink disabled:cursor-default disabled:opacity-40';
const REACTION = 0.15; // seconds between hearing a line start and pressing the key
const SPEEDS = [0.5, 0.75, 1];
const KEYS: [string[], string][] = [
  [['Space'], 'Play or pause'],
  [['S'], 'Sync the selected line, then select the next'],
  [['←', '→'], 'Move the video by 2 s (with Shift: 0.5 s)'],
  [['↑', '↓'], 'Select another line'],
  [['Ctrl', 'Z'], 'Undo'],
];

// YouTube mostly knows it as soon as the player is ready; 0 if it doesn't.
export async function readLength(player: YouTubePlayer): Promise<number> {
  for (let n = 0; n < 10; n++) {
    const s = await player.getDuration();
    if (s) return s;
    await new Promise((r) => { setTimeout(r, 300); });
  }
  return 0;
}

interface Props {
  videoId: string;
  lines: RawLine[];
  points: SyncPoint[]; // between the lines' clock and the video's; none if they are the same
  guess?: number[]; // where each line is in the video as things stand, for lines without a time
  onChange: (lines: RawLine[]) => void;
  onLength?: (seconds: number) => void; // of the video
}

// Select a line, put the video where it starts (playing or paused) and sync it.
// The next line is selected by itself, so tapping along works too.
export function TapSync({ videoId, lines, points, guess, onChange, onLength }: Props) {
  const player = useRef<YouTubePlayer | null>(null);
  const live = (): YouTubePlayer | null => (player.current?.getIframe()?.isConnected ? player.current : null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // The selected line; past the end when the last one is done.
  const [selected, setSelected] = useState(() => { const i = lines.findIndex((l) => l.time == null); return i < 0 ? 0 : i; });
  const [history, setHistory] = useState<{ lines: RawLine[]; selected: number }[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);

  // The keys belong to this tool, not to the button that opened it.
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const ol = list.current!;
    const row = ol.children[selected] as HTMLElement | undefined;
    if (!row) return;
    const top = row.offsetTop - ol.offsetTop;
    if (top < ol.scrollTop || top + 3 * row.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTop = top - 80;
  }, [selected]);

  const change = (next: RawLine[]) => {
    setHistory([...history, { lines, selected }]);
    onChange(next);
  };
  const place = (index: number, time: number) => change(timeLine(lines, index, Math.max(0, Math.round(time * 100) / 100)));
  const videoTime = (index: number) => {
    const time = lines[index]?.time;
    return time == null ? guess?.[index] : lineToVideo(time, points);
  };
  // The line the video is on. Only marked: the selected line stays, so any line can be synced meanwhile.
  const [current, setCurrent] = useState(-1);
  const findCurrent = useRef(async () => {});
  findCurrent.current = async () => {
    const at = await live()?.getCurrentTime();
    if (at == null) return;
    let best = -1;
    let start = -Infinity;
    lines.forEach((_, i) => {
      const t = videoTime(i);
      if (t != null && t <= at && t >= start) { best = i; start = t; }
    });
    setCurrent(best);
  };
  useEffect(() => {
    const id = setInterval(() => void findCurrent.current(), 50);
    return () => clearInterval(id);
  }, []);
  // The time a line would get now. Paused: exactly where the video is.
  const timeNow = async () => {
    const p = live();
    return p ? videoToLine(Math.max(0, await p.getCurrentTime() - (playing ? REACTION * speed : 0)), points) : null;
  };
  const sync = async () => {
    const time = selected < lines.length ? await timeNow() : null;
    if (time == null) return;
    place(selected, time);
    setSelected(selected + 1);
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    const at = videoTime(last.selected);
    if (playing && at != null) live()?.seekTo(Math.max(0, at - 3), true); // tapping along: another try
    setHistory(history.slice(0, -1));
    setSelected(last.selected);
    onChange(last.lines);
  };
  // From the exact time, so that it can be checked by ear.
  const playFrom = (index: number) => {
    setSelected(index);
    live()?.seekTo(Math.max(0, videoTime(index)!), true);
    live()?.playVideo();
  };
  const move = async (by: number) => {
    const p = live();
    if (p) p.seekTo(Math.max(0, await p.getCurrentTime() + by), true);
  };
  const toggle = () => (playing ? live()?.pauseVideo() : live()?.playVideo());

  const onKey = useRef((_: KeyboardEvent) => {});
  onKey.current = (e) => {
    const undoing = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z';
    if ((e.ctrlKey || e.metaKey || e.altKey) && !undoing) return;
    if ((e.target as HTMLElement).closest('input, textarea, select')) return;
    // A button reached with the Tab key keeps its own Space.
    if (e.code === 'Space' && (e.target as HTMLElement).closest('button, a, summary')) return;
    const held = { ArrowLeft: () => move(e.shiftKey ? -0.5 : -2), ArrowRight: () => move(e.shiftKey ? 0.5 : 2), ArrowUp: () => setSelected(Math.max(0, selected - 1)), ArrowDown: () => setSelected(Math.min(lines.length - 1, selected + 1)) }[e.code];
    const once = undoing ? undo : e.key.toLowerCase() === 's' ? sync : e.code === 'Space' ? toggle : undefined;
    if (!held && !once) return;
    e.preventDefault();
    if (held) held(); else if (!e.repeat) once!();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => onKey.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  return (
    <div ref={box} tabIndex={-1} className="grid items-start gap-3 outline-none md:grid-cols-2"
      onClick={(e) => { if (e.detail > 0 && !(e.target as HTMLElement).closest('select')) box.current?.focus({ preventScroll: true }); }}>
      <div className="grid gap-2">
        <div className="video-frame h-[240px] overflow-hidden rounded-xl bg-black">
          <YouTube videoId={videoId} className="size-full" iframeClassName="size-full" opts={{ playerVars: { playsinline: 1, rel: 0, disablekb: 1 } }}
            onReady={(e: YouTubeEvent) => { player.current = e.target; setReady(true); void readLength(e.target).then((s) => { if (s) onLength?.(s); }); }}
            onStateChange={(e: YouTubeEvent<number>) => {
              setPlaying(e.data === 1);
              // After a click on the video the keys would go to YouTube.
              if (document.activeElement?.tagName === 'IFRAME') (document.activeElement as HTMLElement).blur();
            }} />
        </div>
        <button type="button" onClick={sync} disabled={!ready || selected >= lines.length}
          className="h-14 cursor-pointer rounded-[10px] bg-accent text-base font-bold text-on disabled:cursor-default disabled:opacity-40">
          {selected >= lines.length ? 'Select a line to sync it' : <>Selected line starts at <Clock read={timeNow} /></>}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={toggle} disabled={!ready}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Pause' : 'Play'}</button>
          <button type="button" className={btn} onClick={undo} disabled={!history.length}><Undo2 size={15} />Undo</button>
          <button type="button" className={btn} onClick={() => { change(lines.map((l) => ({ ...l, time: null }))); setSelected(0); }} disabled={lines.every((l) => l.time == null)}><Trash2 size={15} />Remove all</button>
          <select aria-label="Speed" className={btn} value={speed} onChange={(e) => { const v = Number(e.target.value); setSpeed(v); live()?.setPlaybackRate(v); e.target.blur(); }}>
            {SPEEDS.map((v) => <option key={v} value={v}>{v}×</option>)}
          </select>
        </div>
        <dl aria-label="Keys" className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-[13px]">
          {KEYS.map(([keys, what]) => (
            <Fragment key={what}>
              <dt className="flex gap-1">{keys.map((k) => <kbd key={k} className="rounded-md border border-line2 bg-surface2 px-2 py-0.5 text-center font-mono text-xs font-bold">{k}</kbd>)}</dt>
              <dd className="m-0 text-muted">{what}</dd>
            </Fragment>
          ))}
        </dl>
        <p className="m-0 text-xs text-muted">Click a line to select it, or its ▶ to play from its exact time: if the start is cut off, the time is too late. While the video plays, the time of the line it is on is highlighted; the selected line stays.{guess && ' Times marked ~ follow the lines you synced, so if everything is off by the same amount, one line is enough.'}</p>
      </div>
      <ol ref={list} aria-label="Lines to time" className="m-0 h-[380px] list-none overflow-auto rounded-[10px] border border-line2 p-0 text-sm">
        {lines.map((l, i) => (
          <li key={i} aria-current={i === selected} data-current={i === current || undefined} className={`flex items-center gap-1.5 border-b border-line px-2 py-1 ${i === selected ? 'bg-surface2 font-bold text-accent' : ''}`}>
            <span title={i === current ? 'The video is on this line' : undefined} className={`w-[72px] shrink-0 rounded-md px-1 py-0.5 font-mono text-xs ${i === current ? 'bg-accent text-on' : l.time == null ? 'text-muted' : 'text-ink'}`}>{l.time != null ? stamp(l.time) : guess ? `~${stamp(Math.max(0, guess[i]))}` : '–'}</span>
            <button type="button" onClick={() => setSelected(i)} className="min-w-0 flex-1 cursor-pointer bg-transparent py-1 text-left text-inherit">{l.text}</button>
            {videoTime(i) != null && <button type="button" className={small} onClick={() => playFrom(i)} disabled={!ready} aria-label={`Play line ${i + 1} from its exact time`} title="Play from this line's exact time"><Play size={13} /></button>}
            {l.time != null && <>
              <button type="button" className={small} onClick={() => place(i, l.time! - 0.1)} aria-label={`Line ${i + 1} earlier`} title="0.1 s earlier">−</button>
              <button type="button" className={small} onClick={() => place(i, l.time! + 0.1)} aria-label={`Line ${i + 1} later`} title="0.1 s later">+</button>
              <button type="button" className={small} onClick={() => { change(lines.map((x, n) => (n === i ? { ...x, time: null } : x))); setSelected(i); }} aria-label={`Remove the time of line ${i + 1}`} title="Remove this time"><X size={14} /></button>
            </>}
          </li>
        ))}
      </ol>
    </div>
  );
}

// Its own component, so that the list isn't drawn again at every tick.
function Clock({ read }: { read: () => Promise<number | null> }) {
  const [time, setTime] = useState(0);
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    const id = setInterval(async () => { const t = await latest.current(); if (t != null) setTime(Math.max(0, t)); }, 100);
    return () => clearInterval(id);
  }, []);
  return <span className="font-mono tabular-nums">{stamp(time)}</span>;
}
