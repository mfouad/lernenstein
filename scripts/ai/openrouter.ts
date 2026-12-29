import {
  buildMessages, buildTranslationMessages, lineNumbers, readReply, readTranslations, SCHEMA, TRANSLATION_SCHEMA, wordIds, type LineLevel, type SongGlosses,
} from '../../src/ai/glosses.ts';
import type { AiEvent, AiUsage } from '../../src/ai/events.ts';

// One way to call every model on OpenRouter (Node only: the key never reaches
// the browser). What a model supports is read from OpenRouter's model list, so
// a new model only needs its name added here.
export const MODELS = [
  'openai/gpt-6-luna', // the default
  'google/gemini-4-neon',
  'google/gemini-helium',
  'google/gemini-3.8-flash',
  'google/gemini-3.1-flash-lite',
  'google/gemma-4-31b-it',
  'deepseek/deepseek-v4.1-flash-1214',
  'qwen/qwen4-35b-a3b',
  'mistralai/mistral-5-flash',
  'anthropic/claude-haiku-5.5',
];

const API = 'https://openrouter.ai/api/v1';
const TIMEOUT_MS = 300_000;
const PROGRESS_MS = 200;

export interface ModelInfo {
  id: string;
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string }; // dollars per token
  reasoning?: { mandatory?: boolean; supported_efforts?: string[] } | null;
  top_provider?: { max_completion_tokens?: number | null } | null;
}

let list: Promise<ModelInfo[]> | null = null;
async function modelInfo(id: string): Promise<ModelInfo> {
  list ??= fetch(`${API}/models`, { signal: AbortSignal.timeout(30_000) }).then(async (res) => {
    if (!res.ok) throw new Error(`OpenRouter's model list: ${res.status}`);
    return (await res.json()).data;
  }).catch((err) => { list = null; throw err; });
  const info = (await list).find((m) => m.id === id);
  if (!info) throw new Error(`OpenRouter has no model "${id}" any more`);
  return info;
}

const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

// The reasoning efforts a model accepts, lowest first.
function effortsOf(info: ModelInfo): string[] {
  if (!info.reasoning) return [];
  const listed = info.reasoning.supported_efforts ?? [];
  if (!listed.length) return info.reasoning.mandatory ? [] : ['none'];
  return EFFORTS.filter((e) => listed.includes(e));
}

// Dollars per million tokens, in and out. Models are listed cheapest first.
const priceOf = ({ pricing }: ModelInfo) =>
  [pricing?.prompt, pricing?.completion].map((p) => `$${(Number(p ?? 0) * 1e6).toFixed(2)}`).join(' / ');

export async function describeModels(): Promise<{ id: string; price: string; efforts: string[] }[]> {
  const models = await Promise.all(MODELS.map((id) => modelInfo(id)
    .then((info) => ({ id, price: priceOf(info), efforts: effortsOf(info), cost: Number(info.pricing?.prompt ?? 0) + Number(info.pricing?.completion ?? 0) }))
    .catch(() => ({ id, price: '', efforts: [], cost: Infinity }))));
  return models.sort((a, b) => (a.cost === b.cost ? 0 : a.cost - b.cost)).map(({ cost: _, ...model }) => model);
}

const takesSchema = (info: ModelInfo) => !!info.supported_parameters?.includes('structured_outputs');

// One kind of question: what to send, and how to read the answer.
interface Task<T> {
  name: string;
  schema: unknown;
  all: string[]; // everything that needs an answer
  messages: (only?: string[]) => { role: string; content: string }[];
  read: (raw: string, only: string[]) => { found: Record<string, T>; missing: string[] };
}

function buildRequest(info: ModelInfo, task: Pick<Task<unknown>, 'name' | 'schema'>, messages: unknown[], effort: string | null) {
  const strict = takesSchema(info);
  return {
    model: info.id,
    messages,
    max_tokens: Math.min(32_000, info.top_provider?.max_completion_tokens ?? 32_000),
    reasoning: effort ? { effort } : undefined,
    stream: true,
    // Without schema support the prompt's own description of the JSON has to do.
    ...(strict ? {
      response_format: { type: 'json_schema', json_schema: { name: task.name, strict: true, schema: task.schema } },
      provider: { require_parameters: true }, // only providers that follow the schema
    } : {}),
  };
}

interface Chunk {
  error?: { code?: number; message?: string };
  choices?: {
    delta?: { content?: string | null; reasoning?: string | null };
    message?: { content?: string | null };
    finish_reason?: string | null;
    error?: { message?: string };
  }[];
  usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
}

// The answer in pieces: server-sent events, or one JSON body for errors.
async function* chunksOf(res: Response): AsyncGenerator<Chunk> {
  if (!res.headers.get('content-type')?.includes('event-stream') || !res.body) {
    yield await res.json().catch(() => ({})) as Chunk;
    return;
  }
  let rest = '';
  const decoder = new TextDecoder();
  for await (const bytes of res.body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue; // blank lines and keep-alive comments
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      yield JSON.parse(data) as Chunk;
    }
  }
}

export interface AskOptions {
  effort?: string; // default: the lowest the model has, choosing meanings needs little
  signal?: AbortSignal;
  onEvent?: (event: AiEvent) => void;
}

async function send(key: string, body: unknown, { signal, onEvent }: AskOptions): Promise<{ content: string; usage: AiUsage }> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(`${API}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  let content = '';
  let thinking = 0;
  let finish: string | null | undefined;
  let error: string | undefined;
  let last = 0;
  const usage: AiUsage = { prompt: 0, completion: 0, reasoning: 0, cost: 0 };
  const progress = () => onEvent?.({ type: 'progress', thinking, done: content.match(/"(?:id|line)"\s*:/g)?.length ?? 0 });
  for await (const chunk of chunksOf(res)) {
    const choice = chunk.choices?.[0];
    // Errors can also come with status 200, at the top or on the choice.
    error ??= chunk.error?.message ?? choice?.error?.message;
    content += choice?.delta?.content ?? choice?.message?.content ?? '';
    thinking += choice?.delta?.reasoning?.length ?? 0;
    finish = choice?.finish_reason ?? finish;
    if (chunk.usage) {
      usage.prompt = chunk.usage.prompt_tokens ?? 0;
      usage.completion = chunk.usage.completion_tokens ?? 0;
      usage.reasoning = chunk.usage.completion_tokens_details?.reasoning_tokens ?? 0;
      usage.cost = chunk.usage.cost ?? 0;
    }
    if (Date.now() - last > PROGRESS_MS) { last = Date.now(); progress(); }
  }
  progress();
  if (content) onEvent?.({ type: 'answer', raw: content, usage }); // also a bad one: that is when it's worth a look
  if (error == null && !res.ok) error = res.statusText;
  if (error != null) {
    if (res.status === 401) throw new Error('OpenRouter refused the key: check OPENROUTER_API_KEY in .env');
    if (res.status === 429) throw new Error(`Too many requests for this model, try again later or use another one (${error})`);
    throw new Error(`OpenRouter: ${error}`);
  }
  if (finish === 'length') throw new Error('The answer was cut off: the text is too long for this model, or it spent too much on thinking');
  if (!content) throw new Error('The model sent an empty answer');
  return { content, usage };
}

export interface Usage { missing: string[]; cost: number; tokens: number; seconds: number }

// Asks for everything in one request, then once more for what was left out.
async function ask<T>(key: string, model: string, task: Task<T>, options: AskOptions): Promise<Usage & { found: Record<string, T> }> {
  const started = Date.now();
  const info = await modelInfo(model);
  const efforts = effortsOf(info);
  const effort = options.effort && efforts.includes(options.effort) ? options.effort : efforts[0] ?? null;
  const out = { found: {} as Record<string, T>, missing: task.all, cost: 0, tokens: 0, seconds: 0 };
  let problem: unknown;
  for (let round = 0; round < 2 && out.missing.length > 0; round++) {
    try {
      const messages = task.messages(round ? out.missing : undefined);
      options.onEvent?.({ type: 'request', round: round + 1, total: out.missing.length, effort, schema: takesSchema(info), messages });
      const { content, usage } = await send(key, buildRequest(info, task, messages, effort), options);
      out.cost += usage.cost;
      out.tokens += usage.prompt + usage.completion;
      const read = task.read(content, out.missing);
      Object.assign(out.found, read.found);
      out.missing = read.missing;
      problem = undefined;
    } catch (err) {
      problem = err;
      if (!(err instanceof Error && /JSON/.test(err.message))) break; // asking again only helps with a bad answer
    }
  }
  if (!Object.keys(out.found).length) throw problem ?? new Error('Nothing in the answer matched the text');
  out.seconds = (Date.now() - started) / 1000;
  return out;
}

export type WordAnswer = Usage & { words: SongGlosses['words'] };
export type TranslationAnswer = Usage & { translations: string[]; levels: LineLevel[]; reasons: string[] };

// The main question. Words still missing afterwards are left to the dictionary.
export async function askWords(key: string, model: string, lines: string[], options: AskOptions = {}): Promise<WordAnswer> {
  const { found, ...usage } = await ask(key, model, {
    name: 'word_meanings',
    schema: SCHEMA,
    all: wordIds(lines),
    messages: (only) => buildMessages(lines, only),
    read: (raw, only) => readReply(raw, lines, only),
  }, options);
  return { ...usage, words: Object.values(found) };
}

// An extra, in a request of its own: each line's translation, level and the reason for it.
export async function askTranslations(key: string, model: string, lines: string[], options: AskOptions = {}): Promise<TranslationAnswer> {
  const all = lineNumbers(lines);
  const { found, ...usage } = await ask(key, model, {
    name: 'line_translations',
    schema: TRANSLATION_SCHEMA,
    all,
    messages: (only) => buildTranslationMessages(lines, only),
    read: (raw, only) => readTranslations(raw, lines, only),
  }, options);
  return { ...usage, translations: all.map((n) => found[n]?.translation ?? ''), levels: all.map((n) => found[n]?.level ?? ''), reasons: all.map((n) => found[n]?.reason ?? '') };
}
