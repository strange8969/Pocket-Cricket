import { createReadStream, promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { clientMessage, type ServerMessage } from '../shared/protocol.ts';
import { QuickMatch } from './matchmaking.ts';
import { Rooms, TIMINGS, fail, type Conn, type Timings } from './rooms.ts';

const DIST = path.resolve(import.meta.dirname, '../dist');
const MAX_MESSAGE = 2048;
const MAX_CONNECTIONS = 10_000;
const PING_EVERY = 15_000;
/** Messages allowed in a burst, and refilled per second. */
const BURST = 30;
const PER_SECOND = 10;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg', '.mp4': 'video/mp4',
};

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', // room links are invitations
  'Content-Security-Policy':
    "default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
};

/** The part of a file a Range header asks for: null for all of it, 'bad' if it lies outside the file. */
function rangeOf(header: string | undefined, size: number): { start: number; end: number } | 'bad' | null {
  // Anything else, such as several ranges at once, may be answered with the whole file.
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!first && !last) return null;
  if (first && last && Number(last) < Number(first)) return null;
  // "-500" means the last 500 bytes.
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start > end ? 'bad' : { start, end };
}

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
    'Cache-Control': wanted.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file, range ?? {}).on('error', () => res.destroy()).pipe(res);
}

export function createGameServer(timings: Partial<Timings> = {}, burst = BURST) {
  const rooms = new Rooms({ ...TIMINGS, ...timings });
  const quick = new QuickMatch(rooms);
  const http = createServer((req, res) => {
    serveFile(req, res).catch(() => res.headersSent ? res.destroy() : res.writeHead(500).end());
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE });
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', (ws) => {
    if (wss.clients.size > MAX_CONNECTIONS) return ws.close(1013);
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());

    const conn: Conn = {
      room: null,
      seat: 0,
      send: (message: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
      },
    };

    let tokens = burst;
    let last = Date.now();
    ws.on('message', (data, binary) => {
      const now = Date.now();
      tokens = Math.min(burst, tokens + ((now - last) / 1000) * PER_SECOND);
      last = now;
      if (--tokens < 0) return ws.close(1008, 'Too many messages');
      let json: unknown;
      try {
        json = binary ? null : JSON.parse(String(data));
      } catch {
        json = null;
      }
      const parsed = clientMessage.safeParse(json);
      if (!parsed.success) {
        const badCode = (json as { t?: unknown } | null)?.t === 'join';
        return badCode
          ? fail(conn, 'no-room', 'That is not a match code. Codes have 6 letters and numbers.')
          : fail(conn, 'bad-message', 'The server did not understand that.');
      }
      const m = parsed.data;
      switch (m.t) {
        case 'act': return rooms.act(conn, m.step, m.action);
        case 'rematch': return rooms.rematch(conn);
        case 'leave': return rooms.leave(conn);
        case 'cancelQuick':
          quick.remove(conn);
          if (!conn.room) conn.send({ t: 'idle' });
          return;
      }
      if (conn.room) return fail(conn, 'illegal', 'You are already in a match.');
      if (m.t === 'quick') return quick.add(conn, m.name);
      quick.remove(conn);
      switch (m.t) {
        case 'create': return rooms.createPrivate(conn, m.name);
        case 'join': return rooms.join(conn, m.name, m.code);
        case 'bot': return rooms.createBot(conn, m.name);
        case 'resume': return rooms.resume(conn, m.token, m.soft);
      }
    });

    ws.on('close', () => {
      quick.remove(conn);
      rooms.drop(conn);
    });
  });

  // Finds connections that died without saying so, such as a phone losing signal.
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
  }, PING_EVERY);

  return {
    http,
    rooms,
    async close() {
      clearInterval(pinger);
      for (const ws of wss.clients) ws.terminate();
      rooms.close();
      wss.close();
      http.closeAllConnections();
      await new Promise((done) => http.close(done));
    },
  };
}
