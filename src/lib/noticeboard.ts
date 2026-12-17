import 'server-only';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { notifyNoticeboard } from './noticeboard-events';
import { noticeCategories, noticeFileLimit } from './noticeboard-shared';

type Actor = { id: string; restaurantId: string; name: string; role: string };
export class NoticeError extends Error {}

const bodySchema = z.object({
  title: z.string().trim().min(1).max(140),
  message: z.string().trim().min(1).max(8000),
  category: z.enum(Object.keys(noticeCategories) as [keyof typeof noticeCategories, ...(keyof typeof noticeCategories)[]]),
});
const published = { publishedAt: { not: null }, archivedAt: null } as const;
const attachments = { where: { removedAt: null }, select: { id: true, name: true, mime: true }, orderBy: { id: 'asc' } } as const;

function requireEditor(actor: Actor) {
  if (actor.role !== 'SUPER_USER') throw new NoticeError('Only a Super User can manage announcements.');
}

export async function noticeStatus(actor: Actor) {
  const [unread, latest] = await Promise.all([
    db().$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM "KitchenNotice" n
      WHERE n."restaurantId" = ${actor.restaurantId} AND n."publishedAt" IS NOT NULL AND n."archivedAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "KitchenNoticeReceipt" r WHERE r."noticeId" = n.id
          AND r."userId" = ${actor.id} AND r.revision = n.revision)
    `,
    db().kitchenNotice.findFirst({
      where: { restaurantId: actor.restaurantId, ...published }, orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, urgent: true },
    }),
  ]);
  return { unread: unread[0].total, latest };
}

export async function listNotices(actor: Actor) {
  const editor = actor.role === 'SUPER_USER';
  const notices = await db().kitchenNotice.findMany({
    where: { restaurantId: actor.restaurantId, ...(!editor && published) },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
    include: { attachments, receipts: { where: { userId: actor.id }, select: { revision: true, acknowledgedAt: true } } },
  });
  return notices.map(({ receipts, ...notice }) => {
    const receipt = receipts.find(item => item.revision === notice.revision);
    return { ...notice, read: !!receipt, acknowledged: !!receipt?.acknowledgedAt };
  });
}

export async function noticeReadHistory(actor: Actor, noticeId: string) {
  requireEditor(actor);
  return db().kitchenNoticeReceipt.findMany({
    where: { restaurantId: actor.restaurantId, noticeId },
    orderBy: [{ revision: 'desc' }, { readAt: 'desc' }],
    include: { user: { select: { name: true } } },
  });
}

async function upload(file: FormDataEntryValue | null, kind: 'image' | 'pdf') {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > noticeFileLimit) throw new NoticeError('Each attachment must be 4 MB or smaller.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const starts = (header: number[]) => bytes.subarray(0, header.length).equals(Buffer.from(header));
  const mime = kind === 'pdf' && bytes.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf'
    : kind === 'image' && starts([0xff, 0xd8, 0xff]) ? 'image/jpeg'
    : kind === 'image' && starts([137, 80, 78, 71, 13, 10, 26, 10]) ? 'image/png'
    : kind === 'image' && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
  if (!mime || file.type !== mime) throw new NoticeError('Choose a valid JPG, PNG, WebP image or PDF.');
  const name = file.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160) || 'Attachment';
  return { name, mime, bytes: new Uint8Array(bytes) };
}

export async function saveNotice(actor: Actor, form: FormData) {
  requireEditor(actor);
  const result = bodySchema.safeParse({
    title: form.get('title'), message: form.get('message'), category: form.get('category'),
  });
  if (!result.success) throw new NoticeError('Enter a title, a message and a category.');
  const [image, pdf] = await Promise.all([upload(form.get('image'), 'image'), upload(form.get('pdf'), 'pdf')]);
  const id = String(form.get('id') || randomUUID());
  const create = !form.get('id');
  const intent = form.get('intent');
  if (!['draft', 'publish', 'update'].includes(String(intent))) throw new NoticeError('Choose how to save the announcement.');
  const values = { ...result.data, pinned: form.get('pinned') === 'on', urgent: form.get('urgent') === 'on' };
  return db().$transaction(async tx => {
    const where = { id, restaurantId: actor.restaurantId };
    const previous = !create ? await tx.kitchenNotice.findUnique({
      where: { id_restaurantId: where }, include: { attachments },
    }) : null;
    if (!create && (!previous || previous.archivedAt)) throw new NoticeError('This announcement is unavailable.');
    if ((intent === 'update') !== !!previous?.publishedAt) throw new NoticeError('Refresh the announcement before editing.');
    const replaced = previous?.attachments.filter(file =>
      form.has('remove-' + file.id) || (file.mime === 'application/pdf' ? !!pdf : !!image)) ?? [];
    const material = !!previous?.publishedAt && (previous.title !== values.title || previous.message !== values.message ||
      previous.category !== values.category || previous.urgent !== values.urgent || !!(image || pdf || replaced.length));
    const publishedAt = previous?.publishedAt ?? (intent === 'publish' ? new Date() : null);
    if (previous) {
      const changed = await tx.kitchenNotice.updateMany({
        where: { ...where, editVersion: Number(form.get('editVersion')), archivedAt: null },
        data: { ...values, publishedAt, editVersion: { increment: 1 }, ...(material && { revision: { increment: 1 } }) },
      });
      if (changed.count !== 1) throw new NoticeError('This announcement changed. Refresh it before editing.');
    } else {
      await tx.kitchenNotice.create({ data: { ...where, ...values, authorId: actor.id, authorName: actor.name, publishedAt } });
    }
    if (replaced.length) await tx.kitchenNoticeAttachment.updateMany({
      where: { restaurantId: actor.restaurantId, noticeId: id, id: { in: replaced.map(file => file.id) } }, data: { removedAt: new Date() },
    });
    const additions = [image, pdf].filter(file => file !== null);
    if (additions.length) await tx.kitchenNoticeAttachment.createMany({
      data: additions.map(file => ({ ...file, restaurantId: actor.restaurantId, noticeId: id })),
    });
    if (publishedAt) await notifyNoticeboard(tx, { restaurantId: actor.restaurantId, published: !previous?.publishedAt });
    return id;
  });
}

export async function setNoticeArchived(actor: Actor, id: string, archive: boolean) {
  requireEditor(actor);
  await db().$transaction(async tx => {
    const changed = await tx.kitchenNotice.updateMany({
      where: { id, restaurantId: actor.restaurantId, archivedAt: archive ? null : { not: null } },
      data: { archivedAt: archive ? new Date() : null, editVersion: { increment: 1 } },
    });
    if (!changed.count) throw new NoticeError('This announcement is unavailable.');
    await notifyNoticeboard(tx, { restaurantId: actor.restaurantId });
  });
}

export async function recordNoticeReceipt(actor: Actor, id: string, revision: number, acknowledge: boolean) {
  if (!Number.isSafeInteger(revision) || revision < 1) throw new NoticeError('Refresh the announcement before continuing.');
  await db().$transaction(async tx => {
    const [notice] = await tx.$queryRaw<{ category: string; urgent: boolean }[]>`
      SELECT category, urgent FROM "KitchenNotice" WHERE id = ${id} AND "restaurantId" = ${actor.restaurantId}
        AND revision = ${revision} AND "publishedAt" IS NOT NULL AND "archivedAt" IS NULL FOR SHARE
    `;
    if (!notice) throw new NoticeError('This announcement changed. Open the latest version.');
    if (acknowledge && notice.category !== 'IMPORTANT' && !notice.urgent) throw new NoticeError('This announcement does not require acknowledgement.');
    await tx.$executeRaw`
      INSERT INTO "KitchenNoticeReceipt" ("noticeId", "restaurantId", "userId", revision, "readAt", "acknowledgedAt")
      VALUES (${id}, ${actor.restaurantId}, ${actor.id}, ${revision}, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
        CASE WHEN ${acknowledge} THEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') ELSE NULL END)
      ON CONFLICT ("noticeId", "userId", revision) DO UPDATE
        SET "acknowledgedAt" = COALESCE("KitchenNoticeReceipt"."acknowledgedAt", EXCLUDED."acknowledgedAt")
    `;
    await notifyNoticeboard(tx, { restaurantId: actor.restaurantId, userId: actor.id });
  });
}
