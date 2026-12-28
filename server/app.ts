import { createReadStream, promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { BURST, Hub, MAX_MESSAGE } from './hub.ts';
import type { Timings } from './rooms.ts';
import { HEADERS, KEEP, rangeOf } from './web.ts';

const DIST = path.resolve(import.meta.dirname, '../dist');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg', '.mp4': 'video/mp4',
};

async function serveFile(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
    return;
  }
  // The page handles its own routes, so "/" and "/r/CODE" both get index.html.
  const wanted = pathname === '/' || /^\/r\/[^/]*\/?$/.test(pathname) ? '/index.html' : pathname;
  const file = path.resolve(DIST, `.${wanted}`);
  const inside = file.startsWith(DIST + path.sep) && !wanted.includes('\0');
  const stat = inside ? await fs.stat(file).catch(() => null) : null;
  if (!stat?.isFile()) {
    const unbuilt = wanted === '/index.html';
    res.writeHead(unbuilt ? 503 : 404, { 'Content-Type': 'text/plain' })
      .end(unbuilt ? 'The page has not been built yet. Run: npm run build' : 'Not found');
    return;
  }
  // iPhones only play video from a server that can send it in parts, and skipping needs it everywhere.
  // If-Range asks for a part only if the file is unchanged, which can't be promised without a validator.
  const range = req.method === 'GET' && !req.headers['if-range'] ? rangeOf(req.headers.range, stat.size) : null;
  if (range === 'bad') {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
    return;
  }
  res.writeHead(range ? 206 : 200, {
    ...HEADERS,
    'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'Content-Length': range ? range.end - range.start + 1 : stat.size,
    'Accept-Ranges': 'bytes',
    ...(range && { 'Content-Range': `bytes ${range.start}-${range.end}/${stat.size}` }),
    'Cache-Control': wanted.startsWith('/assets/') ? KEEP : 'no-cache',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file, range ?? {}).on('error', () => res.destroy()).pipe(res);
}

export function createGameServer(timings: Partial<Timings> = {}, burst = BURST, pingEvery?: number) {
  const hub = new Hub(timings, burst, pingEvery);
  const http = createServer((req, res) => {
    serveFile(req, res).catch(() => res.headersSent ? res.destroy() : res.writeHead(500).end());
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE });

  wss.on('connection', (ws) => {
    const link = hub.connect({
      send: (text) => { if (ws.readyState === ws.OPEN) ws.send(text); },
      close: (code, reason) => ws.close(code, reason),
      terminate: () => ws.terminate(),
    });
    ws.on('message', (data, binary) => link.message(binary ? null : String(data)));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => link.closed());
  });

  return {
    http,
    rooms: hub.rooms,
    async close() {
      for (const ws of wss.clients) ws.terminate();
      hub.close();
      wss.close();
      http.closeAllConnections();
      await new Promise((done) => http.close(done));
    },
  };
}
