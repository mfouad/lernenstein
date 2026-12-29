import type { AiEvent, AiTask } from '../ai/events.ts';
import type { GlossFile } from '../ai/glosses.ts';

export const AI_API = '/api/ai-glosses'; // the dev server (scripts/ai/devServer.ts)

// Sends one question to the dev server and passes on its events as they come.
export async function callAi<T>(
  question: { task: AiTask; model: string; effort?: string; lines: string[] }, onEvent: (event: AiEvent) => void, signal: AbortSignal,
): Promise<T> {
  const res = await fetch(AI_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(question), signal });
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `Error ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + decoder.decode(value, { stream: !done })).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as AiEvent;
      onEvent(event);
      if (event.type === 'done') return event.result as T;
      if (event.type === 'error') throw new Error(event.error);
    }
    if (done) throw new Error('The connection ended before the answer did');
  }
}

async function change(url: string, init: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
  return data;
}

// Writes the song's file in the project and returns its path.
export const saveFile = async (file: GlossFile): Promise<string> =>
  (await change(AI_API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(file) })).path;
export const deleteFile = (slug: string) => change(`${AI_API}?slug=${encodeURIComponent(slug)}`, { method: 'DELETE' });
