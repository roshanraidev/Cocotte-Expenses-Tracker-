import { currentUser } from '@/lib/auth';
import { noticeStatus } from '@/lib/noticeboard';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const actor = await currentUser();
  if (!actor) return Response.json(null, { status: 401, headers });
  return Response.json(await noticeStatus(actor), { headers });
}
