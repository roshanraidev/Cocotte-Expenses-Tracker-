import { requireUser } from '@/lib/auth';
import { ROLE_LABELS } from '@/lib/permissions';
import { InstallApp } from '@/components/install-app';

export default async function SettingsPage() {
  const user = await requireUser();
  const role = user.role === 'SUPER_USER' ? ROLE_LABELS.SUPER_USER : user.accessRole ? ROLE_LABELS[user.accessRole] : 'Chef';
  return <div className="max-w-2xl space-y-5">
    <h1 className="page-title">Settings</h1>
    <section className="card" aria-labelledby="account-heading">
      <h2 className="section-title" id="account-heading">Your account</h2>
      <dl className="mt-3 space-y-3">
        <div><dt className="text-sm font-semibold">Name</dt><dd>{user.name}</dd></div>
        <div><dt className="text-sm font-semibold">Email</dt><dd className="break-all">{user.email}</dd></div>
        <div><dt className="text-sm font-semibold">Role</dt><dd>{role}</dd></div>
      </dl>
      <p className="mt-4 text-sm">Contact your administrator to update your account or request a password reset.</p>
    </section>
    <section className="card" aria-labelledby="install-heading">
      <h2 className="section-title mb-3" id="install-heading">Cocotte app</h2>
      <InstallApp instructions/>
    </section>
  </div>;
}
