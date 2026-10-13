import { apiFetch } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

interface AdminOverview {
  tenant: { id: string; name: string; slug: string };
  activeUsers: number;
}

export default async function AdminOverviewPage() {
  const { accessToken } = await requireAdminUser();
  const overview = await apiFetch<AdminOverview>('/admin/overview', { accessToken });

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-semibold text-slate-900">Overview</h1>
      <p className="mt-1 text-sm text-slate-500">{overview.tenant.name}</p>

      <dl className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <dt className="text-sm text-slate-500">Active users</dt>
          <dd className="mt-2 text-3xl font-semibold text-slate-900">{overview.activeUsers}</dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <dt className="text-sm text-slate-500">Bookings</dt>
          <dd className="mt-2 text-sm text-slate-400">Available from milestone 2</dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <dt className="text-sm text-slate-500">Shipments in transit</dt>
          <dd className="mt-2 text-sm text-slate-400">Available from milestone 4</dd>
        </div>
      </dl>
    </div>
  );
}
