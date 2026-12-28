import { networkInterfaces } from 'node:os';
import { GAME_NAME } from '../shared/rules.ts';
import { createGameServer } from './app.ts';
import { botDelay } from './hub.ts';

const port = Number(process.env.PORT ?? 3000);
const server = createGameServer(botDelay(process.env.BOT_DELAY_MS));

server.http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Set PORT to another one.` : e);
  process.exit(1);
});
server.http.listen(port, () => {
  console.log(`${GAME_NAME} is running:\n  http://localhost:${port}`);
  for (const net of Object.values(networkInterfaces()).flat()) {
    if (net?.family === 'IPv4' && !net.internal) console.log(`  http://${net.address}:${port}  (same Wi-Fi)`);
  }
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void server.close().then(() => process.exit(0)));
}
