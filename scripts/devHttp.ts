import type { IncomingMessage, ServerResponse } from 'node:http';

// Shared by the Studio's routes on the dev server.

export function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

// Other websites open in this browser, or devices on the network, must not
// spend the key or write files.
export const fromStudio = (req: IncomingMessage) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && req.headers['sec-fetch-site'] === 'same-origin';

export async function readBody(req: IncomingMessage, max: number): Promise<string> {
  req.setEncoding('utf8'); // a letter can be split between two chunks
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > max) throw new Error('The text is too long');
  }
  return text;
}
