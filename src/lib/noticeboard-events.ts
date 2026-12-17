import 'server-only';
import { Client } from 'pg';
import type { Prisma } from '@/generated/prisma/client';

type Update = { restaurantId: string; userId?: string; published?: boolean };
type Subscriber = (update?: Update) => void;
const channel = 'cocotte_kitchen_noticeboard';

class NoticeEvents {
  private subscribers = new Map<Subscriber, () => void>();
  private client?: Client;
  private listening = false;
  private retry?: ReturnType<typeof setTimeout>;

  subscribe(callback: Subscriber, close: () => void) {
    this.subscribers.set(callback, close);
    if (this.listening) queueMicrotask(() => { if (this.subscribers.has(callback)) callback(); });
    else void this.connect();
    return () => {
      this.subscribers.delete(callback);
      if (this.subscribers.size) return;
      clearTimeout(this.retry);
      this.retry = undefined;
      const client = this.client;
      this.listening = false;
      this.client = undefined;
      void client?.end().catch(() => {});
    };
  }

  closeStreams() {
    for (const close of this.subscribers.values()) close();
  }

  private async connect() {
    if (this.client || !this.subscribers.size) return;
    const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    this.client = client;
    const reconnect = () => {
      if (this.client !== client) return;
      this.listening = false;
      this.client = undefined;
      void client.end().catch(() => {});
      this.retry = setTimeout(() => { void this.connect(); }, 1500);
    };
    client.on('error', reconnect);
    client.on('end', reconnect);
    client.on('notification', message => {
      if (!message.payload) return;
      try {
        const update: Update = JSON.parse(message.payload);
        if (typeof update.restaurantId !== 'string') return;
        for (const callback of this.subscribers.keys()) callback(update);
      } catch {
        // Ignore malformed messages from other database clients.
      }
    });
    try {
      await client.connect();
      await client.query('LISTEN cocotte_kitchen_noticeboard');
      if (this.client !== client) return;
      this.listening = true;
      for (const callback of this.subscribers.keys()) callback();
    } catch {
      reconnect();
    }
  }
}

const address = globalThis as typeof globalThis & { cocotteNoticeEvents?: NoticeEvents };
if (!address.cocotteNoticeEvents) {
  const events = new NoticeEvents();
  address.cocotteNoticeEvents = events;
  process.once('SIGTERM', () => events.closeStreams());
  process.once('SIGINT', () => events.closeStreams());
}
export const noticeEvents = address.cocotteNoticeEvents;

export async function notifyNoticeboard(tx: Prisma.TransactionClient, update: Update) {
  await tx.$queryRaw`SELECT pg_notify(${channel}, ${JSON.stringify(update)})::text`;
}
