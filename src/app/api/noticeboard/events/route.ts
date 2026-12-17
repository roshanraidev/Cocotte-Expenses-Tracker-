import { currentUser } from '@/lib/auth';
import { noticeEvents } from '@/lib/noticeboard-events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const actor = await currentUser();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!actor) return new Response(null, { status: 401, headers });
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (message: string) => controller.enqueue(encoder.encode(message));
      const close = () => { cleanup(); controller.close(); };
      const unsubscribe = noticeEvents.subscribe(update => {
        if (update && (update.restaurantId !== actor.restaurantId || (update.userId && update.userId !== actor.id))) return;
        send(`data: ${update?.published ? 'published' : 'sync'}\n\n`);
      }, close);
      const heartbeat = setInterval(() => send(': keepalive\n\n'), 20_000);
      // Reauthenticate periodically and let EventSource reconnect automatically.
      const expiry = setTimeout(close, 120_000);
      cleanup = () => {
        unsubscribe();
        clearInterval(heartbeat);
        clearTimeout(expiry);
        request.signal.removeEventListener('abort', close);
      };
      send(': connected\n\n');
      if (request.signal.aborted) close();
      else request.signal.addEventListener('abort', close, { once: true });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { ...headers, 'Content-Type': 'text/event-stream', 'Connection': 'close', 'X-Accel-Buffering': 'no' } });
}
