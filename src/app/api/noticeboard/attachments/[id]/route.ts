import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentUser();
  if (!actor) return new Response(null, { status: 401, headers });
  const { id } = await params;
  const file = await db().kitchenNoticeAttachment.findFirst({
    where: { id, restaurantId: actor.restaurantId, removedAt: null,
      ...(actor.role !== 'SUPER_USER' && { notice: { publishedAt: { not: null }, archivedAt: null } }) },
    select: { bytes: true, mime: true, name: true },
  });
  if (!file) return new Response(null, { status: 404, headers });
  const name = encodeURIComponent(file.name.toWellFormed()).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16));
  return new Response(new Uint8Array(file.bytes), { headers: {
    ...headers, 'Content-Type': file.mime,
    'Content-Disposition': `${file.mime === 'application/pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${name}`,
    'Content-Security-Policy': "default-src 'none'; sandbox",
  } });
}
