import 'server-only';

import { z } from 'zod';
import { db } from './db';
import { can, type PermissionActor } from './permissions';
import { canViewHiddenRecipes } from './recipes';
import { feedbackMessageLimit, resolutionLimit, type FeedbackStatus } from './feedback-shared';
import type { Prisma } from '@/generated/prisma/client';

type Actor = PermissionActor & { id: string; name: string; restaurantId: string };

export class FeedbackError extends Error {}

const text = (limit: number) => z.string().max(limit).transform(value =>
  value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
).pipe(z.string().min(1));
const submitInput = z.object({
  recipeId: z.string().min(1).max(200),
  requestId: z.uuid(),
  message: text(feedbackMessageLimit),
});
const reviewInput = z.object({
  id: z.uuid(),
  revision: z.coerce.number().int().min(0).max(2147483646),
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']),
  message: z.string().max(resolutionLimit).nullish(),
});

function visibleRecipe(actor: Actor, id: string) {
  const hidden = canViewHiddenRecipes(actor);
  return {
    id, restaurantId: actor.restaurantId,
    type: { restaurantId: actor.restaurantId, visible: hidden ? undefined : true },
    visible: hidden ? undefined : true,
  };
}

export async function feedbackSnapshot(actor: Actor, recipeId: string) {
  if (!can(actor, 'recipes.view')) return null;
  const prisma = db();
  return prisma.$transaction(async tx => {
    if (!await tx.recipe.findFirst({ where: visibleRecipe(actor, recipeId), select: { id: true } })) return null;
    const where = { restaurantId: actor.restaurantId, recipeId };
    const [statuses, own] = await Promise.all([
      tx.recipeFeedback.groupBy({ by: ['status'], where }),
      tx.recipeFeedback.findMany({
        where: { ...where, authorId: actor.id }, orderBy: { submittedAt: 'desc' },
        select: { id: true, status: true, message: true, resolution: true, submittedAt: true },
      }),
    ]);
    const status = (['OPEN', 'IN_REVIEW', 'RESOLVED'] as const)
      .find(candidate => statuses.some(row => row.status === candidate)) ?? null;
    return { status, own: own.map(row => ({ ...row, submittedAt: row.submittedAt.toISOString() })) };
  }, { isolationLevel: 'RepeatableRead' });
}

export async function submitFeedback(actor: Actor, raw: unknown) {
  if (!can(actor, 'recipes.view')) throw new FeedbackError('You cannot report issues for this recipe.');
  const parsed = submitInput.safeParse(raw);
  if (!parsed.success) throw new FeedbackError('Enter a report of up to 1,500 characters.');
  const { recipeId, requestId, message } = parsed.data;
  return db().$transaction(async tx => {
    const recipe = await tx.recipe.findFirst({ where: visibleRecipe(actor, recipeId), select: { name: true } });
    if (!recipe) throw new FeedbackError('This recipe is no longer available.');
    const where = { restaurantId: actor.restaurantId, recipeId, authorId: actor.id };
    const lock = JSON.stringify(['recipe-feedback', actor.restaurantId, recipeId, actor.id]);
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
    const existing = await tx.recipeFeedback.findFirst({
      where: { ...where, OR: [
        { requestId },
        { message, status: { not: 'RESOLVED' }, submittedAt: { gte: new Date(Date.now() - 120_000) } },
      ] },
      select: { id: true },
    });
    if (existing) return existing.id;
    const report = await tx.recipeFeedback.create({
      data: { ...where, requestId, message, recipeName: recipe.name, authorName: actor.name },
      select: { id: true },
    });
    return report.id;
  });
}

const nextStatus: Record<FeedbackStatus, FeedbackStatus> = {
  OPEN: 'IN_REVIEW', IN_REVIEW: 'RESOLVED', RESOLVED: 'OPEN',
};

export async function reviewFeedback(actor: Actor, raw: unknown) {
  if (!can(actor, 'feedback.view')) throw new FeedbackError('You cannot manage recipe feedback.');
  const parsed = reviewInput.safeParse(raw);
  if (!parsed.success) throw new FeedbackError('Invalid review. Refresh the report and try again.');
  const { id, revision, status } = parsed.data;
  const resolution = text(resolutionLimit).safeParse(parsed.data.message);
  if (status === 'RESOLVED' && !resolution.success) throw new FeedbackError('Enter a resolution of up to 1,000 characters.');
  const message = status === 'RESOLVED' && resolution.success ? resolution.data : null;
  const where = { id, restaurantId: actor.restaurantId };
  await db().$transaction(async tx => {
    const current = await tx.recipeFeedback.findFirst({ where, select: { status: true, revision: true } });
    if (!current || current.revision !== revision || nextStatus[current.status] !== status) {
      throw new FeedbackError('This report has changed. Refresh the page and try again.');
    }
    const updated = await tx.recipeFeedback.updateMany({
      where: { ...where, revision },
      data: { status, revision: { increment: 1 }, reviewerId: actor.id, resolution: message,
        resolvedAt: status === 'RESOLVED' ? new Date() : null },
    });
    if (!updated.count) throw new FeedbackError('This report has changed. Refresh the page and try again.');
    await tx.recipeFeedbackEvent.create({ data: {
      restaurantId: actor.restaurantId, feedbackId: id, actorId: actor.id, actorName: actor.name,
      revision: revision + 1, fromStatus: current.status, toStatus: status, message,
    } });
  });
}

export function unresolvedFeedbackWhere(restaurantId: string) {
  return { restaurantId, status: { not: 'RESOLVED' } } satisfies Prisma.RecipeFeedbackWhereInput;
}

export async function feedbackEditorReturn(actor: Actor, recipeId: string, reportId: unknown) {
  if (!can(actor, 'feedback.view') || !z.uuid().safeParse(reportId).success) return null;
  const report = await db().recipeFeedback.findFirst({
    where: { id: String(reportId), recipeId, restaurantId: actor.restaurantId }, select: { id: true },
  });
  return report ? '/admin/recipe-feedback/' + report.id : null;
}
