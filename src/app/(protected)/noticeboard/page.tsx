import { requireUser } from '@/lib/auth';
import { listNotices } from '@/lib/noticeboard';
import { Noticeboard } from './workspace';
import './noticeboard.css';

export default async function NoticeboardPage() {
  const actor = await requireUser();
  const notices = await listNotices(actor);
  return <Noticeboard editor={actor.role === 'SUPER_USER'} notices={notices.map(notice => ({
    ...notice, publishedAt: notice.publishedAt?.toISOString() ?? null,
    archivedAt: notice.archivedAt?.toISOString() ?? null,
    createdAt: notice.createdAt.toISOString(), updatedAt: notice.updatedAt.toISOString(),
  }))} />;
}
