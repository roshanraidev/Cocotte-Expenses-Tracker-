import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { can } from '@/lib/permissions';
import { feedbackLabels } from '@/lib/feedback-shared';
import { feedbackDate } from '../presentation';
import { FeedbackReviewForm } from './review-form';

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('feedback.view');
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const report = await db().recipeFeedback.findFirst({
    where: { id, restaurantId: user.restaurantId },
    include: { recipe: { select: { name: true, archivedAt: true } }, history: { orderBy: { revision: 'asc' } } },
  });
  if (!report) notFound();
  const recipePath = '/recipes/' + encodeURIComponent(report.recipeId);
  const editParams = new URLSearchParams({ id: report.recipeId, feedback: id });

  return <article className="feedback-management space-y-5">
    <Link href={'/admin/recipe-feedback?status=' + report.status} className="underline">Back to Recipe Feedback</Link>
    <h1 className="page-title">{report.recipe.name}</h1>
    <section className="feedback-group space-y-3">
      <h2 className="section-title">Original report</h2>
      {report.recipe.name !== report.recipeName && <p>Recipe name when reported · {report.recipeName}</p>}
      <p><strong>{report.authorName}</strong> · <time dateTime={report.submittedAt.toISOString()}>{feedbackDate(report.submittedAt)}</time></p>
      <p className="feedback-message">{report.message}</p>
      <p className="feedback-flag" data-status={report.status}>{feedbackLabels[report.status]}</p>
      <div className="flex flex-wrap gap-2">
        {can(user, 'recipes.view') && <Link className="btn btn-secondary" href={recipePath}>Open recipe</Link>}
        {!report.recipe.archivedAt && can(user, 'recipes.edit') && <Link className="btn btn-secondary" href={'/recipes/edit?' + editParams}>Edit recipe</Link>}
      </div>
      {report.recipe.archivedAt && <p>The recipe is archived. Restore it before editing.</p>}
    </section>
    <section className="feedback-group">
      <FeedbackReviewForm key={report.revision} id={id} revision={report.revision} status={report.status} />
    </section>
    {!!report.history.length && <section className="feedback-group">
      <h2 className="section-title">Review history</h2>
      <ol className="feedback-own-list">
        {report.history.map(event => <li key={event.id}>
          <p><strong>{event.toStatus === 'OPEN' ? 'Reopened' : feedbackLabels[event.toStatus]}</strong> · {event.actorName} · <time dateTime={event.createdAt.toISOString()}>{feedbackDate(event.createdAt)}</time></p>
          {event.message && <p className="feedback-message">{event.message}</p>}
        </li>)}
      </ol>
    </section>}
  </article>;
}
