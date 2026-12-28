import type { Conn, Rooms } from './rooms.ts';

/** Pairs the first two people waiting. */
export class QuickMatch {
  private readonly waiting = new Map<Conn, string>();
  private readonly rooms: Rooms;

  constructor(rooms: Rooms) {
    this.rooms = rooms;
  }

  add(conn: Conn, name: string) {
    if (this.waiting.has(conn)) return;
    const [first] = this.waiting;
    if (!first) {
      this.waiting.set(conn, name);
      conn.send({ t: 'queued' });
      return;
    }
    this.waiting.delete(first[0]);
    this.rooms.createQuick(first[0], first[1], conn, name);
  }

  has(conn: Conn): boolean {
    return this.waiting.has(conn);
  }

  remove(conn: Conn) {
    this.waiting.delete(conn);
  }
}
