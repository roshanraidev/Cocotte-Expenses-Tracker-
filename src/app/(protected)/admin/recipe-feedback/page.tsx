import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { LiveRefresh } from '@/components/live-refresh';
import { feedbackLabels, type FeedbackStatus } from '@/lib/feedback-shared';
import { feedbackDate } from './presentation';

export default async function RecipeFeedbackPage({ searchParams }: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requirePermission('feedback.view');
  const { status: selected } = await searchParams;
  const status = selected === 'IN_REVIEW' || selected === 'RESOLVED' ? selected : 'OPEN';
  const reports = await db().recipeFeedback.findMany({
    where: { restaurantId: user.restaurantId, status },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    select: { id: true, recipeId: true, recipeName: true, authorName: true, message: true, submittedAt: true, status: true, recipe: { select: { name: true } } },
  });
  const groups = Map.groupBy(reports, report => report.recipeId);

  return <section className="feedback-management">
    <LiveRefresh />
    <h1 className="page-title">Recipe Feedback</h1>
    <nav className="feedback-tabs" aria-label="Feedback status">
      {(Object.entries(feedbackLabels) as [FeedbackStatus, string][]).map(([key, label]) =>
        <Link key={key} href={'/admin/recipe-feedback?status=' + key} aria-current={status === key ? 'page' : undefined}>{label}</Link>)}
    </nav>
    {!reports.length && <p>No {feedbackLabels[status].toLowerCase()} reports.</p>}
    {[...groups.values()].map(group => <section key={group[0].recipeId} className="feedback-group">
      <h2 className="section-title">{group[0].recipe.name}</h2>
      {group.map(report => <article key={report.id} className="feedback-list-item">
        <div>
          <p><strong>{report.authorName}</strong> · <time dateTime={report.submittedAt.toISOString()}>{feedbackDate(report.submittedAt)}</time></p>
          <p className="feedback-message">{report.message}</p>
          <span className="feedback-flag" data-status={report.status}>{feedbackLabels[report.status]}</span>
        </div>
        <Link className="btn btn-secondary" href={'/admin/recipe-feedback/' + report.id}>Review recipe</Link>
      </article>)}
    </section>)}
  </section>;
}
