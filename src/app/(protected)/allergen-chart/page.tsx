import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { chartHistory, publishedChart, workingChart } from '@/lib/allergen-chart/service';
import { columns } from '@/lib/allergen-chart/document';
import { ChartWorkspace } from './workspace';
import './chart.css';

export default async function AllergenChartPage({ searchParams }: { searchParams: Promise<{ history?: string }> }) {
  const user = await requireUser();
  const editable = can(user, 'allergens.edit');
  if (editable && (await searchParams).history === '1') {
    const history = await chartHistory(user.restaurantId);
    return <section className="max-w-4xl space-y-4">
      <Link href="/allergen-chart" className="underline">Back to Allergen Chart</Link>
      <h1 className="page-title">Allergen Chart history</h1>
      {!history.length && <p>No chart versions yet.</p>}
      {history.map(version => <details className="card" key={version.id}>
        <summary>Version {version.revision} · {version.publishedAt ? 'Published' : 'Draft'} · {version.editorName} · {version.createdAt.toLocaleString('en-GB', { timeZone: 'Europe/London' })}</summary>
        {version.verifierName && <p>Verified by {version.verifierName} · {version.publishedAt?.toLocaleString('en-GB', { timeZone: 'Europe/London' })}</p>}
        <ul className="allergen-change-list">
          {version.changes.map(change => <li key={change.id}>
            {change.dishName} · {columns[change.column]} · {change.previousValue || 'Blank'} → {change.newValue || 'Blank'}
            {' · Removable '}{change.previousRemovable ? 'yes' : 'no'} → {change.newRemovable ? 'yes' : 'no'}
            {' · Needs review '}{change.previousUncertain ? 'yes' : 'no'} → {change.newUncertain ? 'yes' : 'no'}
          </li>)}
        </ul>
        {!version.changes.length && <p>No allergen cell changes in this version.</p>}
      </details>)}
    </section>;
  }
  const [published, working] = await Promise.all([
    publishedChart(user.restaurantId), editable ? workingChart(user.restaurantId) : null,
  ]);
  return <ChartWorkspace published={published} working={working} editable={editable} />;
}
