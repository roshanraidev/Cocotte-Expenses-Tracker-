import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { storedPermissions } from '@/lib/permissions';
import RoleSettings from './role-settings';

export default async function AccessSettingsPage() {
  const actor = await requirePermission('users.permissions');
  const policies = await db().accessRolePolicy.findMany({
    where: { restaurantId: actor.restaurantId }, select: { role: true, permissions: true },
  });
  return <>
    <h1 className="page-title mb-5">Access Settings</h1>
    <RoleSettings editable={actor.role === 'SUPER_USER'}
      policies={Object.fromEntries(policies.map(policy => [policy.role, storedPermissions(policy.permissions)]))}/>
    <Link className="btn btn-secondary mt-5" href="/admin/users">Manage individual access</Link>
  </>;
}
