// What the dev server reports while a model works, one JSON object per line.
export type AiTask = 'words' | 'translations';

export interface AiUsage { prompt: number; completion: number; reasoning: number; cost: number }

export type AiEvent =
  // A request goes out; the second round only asks for what was left out.
  | { type: 'request'; round: number; total: number; effort: string | null; schema: boolean; messages: { role: string; content: string }[] }
  // So far: characters of thinking, and entries in the answer.
  | { type: 'progress'; thinking: number; done: number }
  // The whole answer as the model wrote it, before it is checked.
  | { type: 'answer'; raw: string; usage: AiUsage }
  | { type: 'done'; result: unknown }
  | { type: 'error'; error: string };
