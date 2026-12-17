'use server';

import { requireUser } from '@/lib/auth';
import { NoticeError, noticeReadHistory, recordNoticeReceipt, saveNotice, setNoticeArchived } from '@/lib/noticeboard';

async function respond(action: () => Promise<unknown>) {
  try {
    await action();
    return { error: '' };
  } catch (error) {
    if (error instanceof NoticeError) return { error: error.message };
    console.error('Noticeboard operation failed', error instanceof Error ? error.name : 'unknown');
    return { error: 'The update could not be saved. Try again.' };
  }
}

export async function saveAnnouncement(form: FormData) {
  const actor = await requireUser();
  return respond(() => saveNotice(actor, form));
}

export async function archiveAnnouncement(id: string, archive: boolean) {
  const actor = await requireUser();
  if (typeof id !== 'string' || typeof archive !== 'boolean') return { error: 'Invalid announcement.' };
  return respond(() => setNoticeArchived(actor, id, archive));
}

export async function readAnnouncement(id: string, revision: number, acknowledge: boolean) {
  const actor = await requireUser();
  if (typeof id !== 'string' || typeof acknowledge !== 'boolean') return { error: 'Invalid announcement.' };
  return respond(() => recordNoticeReceipt(actor, id, revision, acknowledge));
}

export async function announcementHistory(id: string) {
  const actor = await requireUser();
  if (actor.role !== 'SUPER_USER' || typeof id !== 'string') return [];
  return (await noticeReadHistory(actor, id)).map(row => ({
    userId: row.userId, name: row.user.name, revision: row.revision,
    readAt: row.readAt.toISOString(), acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
  }));
}
