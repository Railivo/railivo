import type { Metadata } from 'next';
import { logoutAction } from '../admin/actions';

export const metadata: Metadata = { title: 'No access' };

export default function NoAccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold text-slate-900">No access to the admin panel</h1>
        <p className="mt-2 text-sm text-slate-500">
          Your account is signed in but doesn't have an admin or operations role.
        </p>
        <form action={logoutAction} className="mt-6">
          <button
            type="submit"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Log out
          </button>
        </form>
      </div>
    </main>
  );
}
