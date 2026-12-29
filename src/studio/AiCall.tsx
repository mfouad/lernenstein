import { useEffect, useState } from 'react';
import type { AiEvent, AiUsage } from '../ai/events.ts';

interface Round { total: number; effort: string | null; schema: boolean; prompt: string; thinking: number; done: number; raw?: string; usage?: AiUsage }
export interface Call { title: string; unit: string; started: number; ended?: number; error?: string; rounds: Round[] }

export const newCall = (title: string, unit: string): Call => ({ title, unit, started: Date.now(), rounds: [] });

export function onCallEvent(call: Call, event: AiEvent): Call {
  if (event.type === 'request') {
    const prompt = event.messages.map((m) => `[${m.role}]\n${m.content}`).join('\n\n');
    return { ...call, rounds: [...call.rounds, { total: event.total, effort: event.effort, schema: event.schema, prompt, thinking: 0, done: 0 }] };
  }
  const last = (patch: Partial<Round>) => ({ ...call, rounds: call.rounds.map((r, i) => (i === call.rounds.length - 1 ? { ...r, ...patch } : r)) });
  if (event.type === 'progress') return last({ thinking: event.thinking, done: event.done });
  if (event.type === 'answer') return last({ raw: event.raw, usage: event.usage });
  return { ...call, ended: Date.now(), ...(event.type === 'error' && { error: event.error }) };
}

// JSON as the model sent it, only indented; anything else as it is.
function pretty(raw: string): string {
  try { return JSON.stringify(JSON.parse(raw), null, 1); } catch { return raw; }
}

const pre = 'mb-0 mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-bg p-2 font-mono text-[11px] text-muted';

// One question to the model: how hard it thinks, how far it is, what it cost,
// and the exact prompt and answer.
export function AiCall({ call }: { call: Call }) {
  const [now, setNow] = useState(Date.now);
  const running = call.ended == null;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running]);

  const round = call.rounds.at(-1);
  const seconds = Math.max(0, Math.round(((call.ended ?? now) - call.started) / 1000));
  // A second try only asks for what is missing: the rest is done already.
  const total = call.rounds[0]?.total ?? 0;
  const done = round ? total - round.total + Math.min(round.done, round.total) : 0;
  const status = call.error ? 'Failed'
    : !running ? 'Done'
    : !round ? 'Starting…'
    : round.done > 0 ? `Answering${call.rounds.length > 1 ? ', second try for the missing ones' : ''}…`
    : round.thinking > 0 ? 'Thinking…' : 'Waiting for the model…';
  const used = call.rounds.flatMap((r) => r.usage ?? []);
  const sum = (key: keyof AiUsage) => used.reduce((n, u) => n + u[key], 0);
  const facts = [
    `Effort: ${round?.effort ?? 'model default'}`,
    round && (round.schema ? 'Strict format' : 'Format by prompt only'),
    used.length > 0 && `Tokens: ${sum('prompt').toLocaleString('en')} in, ${sum('completion').toLocaleString('en')} out${sum('reasoning') ? ` (${sum('reasoning').toLocaleString('en')} thinking)` : ''}`,
    used.length > 0 && (sum('cost') ? `$${sum('cost').toFixed(5)}` : 'Free'),
  ].filter(Boolean);

  return (
    <section aria-label={call.title} className="min-w-0 rounded-[10px] border border-line2 bg-surface2 p-3 text-xs">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h4 className="m-0 text-sm font-bold">{call.title}</h4>
        <span className={call.error ? 'text-bad' : running ? 'text-accent' : 'text-good'}>{status}</span>
        <span className="ml-auto font-mono text-muted">{seconds} s</span>
      </div>
      <progress aria-label={`${call.title}: progress`} max={total || 1} value={done} style={{ accentColor: 'var(--accent)' }} className="mt-2 block h-1.5 w-full" />
      <p className="mb-0 mt-1.5 text-muted">
        {round ? `${done} of ${total} ${call.unit}` : ''}
        {round && round.thinking > 0 ? ` · ${round.thinking.toLocaleString('en')} characters of thinking` : ''}
      </p>
      <p className="mb-0 mt-1 text-muted">{facts.join(' · ')}</p>
      {call.error && <p className="mb-0 mt-1 text-bad">{call.error}</p>}
      {call.rounds.map((r, i) => {
        const which = call.rounds.length > 1 ? `, try ${i + 1}` : '';
        return (
          <div key={i} className="mt-2 grid gap-1">
            <details><summary className="cursor-pointer font-semibold">Prompt{which}</summary><pre className={pre}>{r.prompt}</pre></details>
            {r.raw != null && <details><summary className="cursor-pointer font-semibold">Raw answer{which}</summary><pre className={pre}>{pretty(r.raw)}</pre></details>}
          </div>
        );
      })}
    </section>
  );
}
