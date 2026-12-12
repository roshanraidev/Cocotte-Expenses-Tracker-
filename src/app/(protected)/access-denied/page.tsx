import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { can } from '@/lib/permissions';

export default async function AccessDenied() {
  const user = await requireUser();
  return <section className="card max-w-2xl">
    <h1 className="page-title">Access restricted</h1>
    <p className="my-4">Your account does not have permission for this area. Ask your administrator to review your access.</p>
    <Link className="btn" href={can(user, 'recipes.view') ? '/recipes' : '/settings'}>
      {can(user, 'recipes.view') ? 'Recipe Library' : 'Account settings'}
    </Link>
  </section>;
}
