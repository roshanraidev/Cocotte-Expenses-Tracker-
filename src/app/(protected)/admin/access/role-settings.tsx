'use client';

import { useActionState, useState } from 'react';
import { PermissionMatrix } from '@/components/permission-matrix';
import { DEFAULT_PERMISSIONS, ROLE_LABELS, effectivePermissions, type AccessRole, type Overrides, type Permission } from '@/lib/permissions';
import { manageUser } from '../users/actions';

export default function RoleSettings({ editable, policies }: {
  editable: boolean;
  policies: Partial<Record<AccessRole, Permission[]>>;
}) {
  const [role, setRole] = useState<AccessRole>('MANAGER');
  const [overrides, setOverrides] = useState<Overrides>({});
  const [result, action, pending] = useActionState(manageUser, { error: '', success: '' });
  const defaults = policies[role] ?? DEFAULT_PERMISSIONS[role];
  const selected = effectivePermissions(role, overrides, defaults);
  return <section className="card max-w-3xl space-y-4">
    <label className="block max-w-xs">Staff role
      <select value={role} disabled={pending} onChange={event => {
        setRole(event.target.value as AccessRole);
        setOverrides({});
      }}>
        {Object.entries(ROLE_LABELS).filter(([key]) => key !== 'SUPER_USER').map(([key, label]) =>
          <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <form action={action} className="space-y-4">
    <input type="hidden" name="operation" value="policy"/>
    <input type="hidden" name="accessRole" value={role}/>
    {selected.map(permission => <input key={permission} type="hidden" name="permissions" value={permission}/>)}
    <PermissionMatrix editingDefaults role={role} defaults={defaults} overrides={overrides} onChange={setOverrides} disabled={!editable || pending}/>
    {editable && <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save role defaults'}</button>}
    {result.error && <p className="notice" role="alert">{result.error}</p>}
    {result.success && <p className="notice" role="status">{result.success}</p>}
    </form>
  </section>;
}
