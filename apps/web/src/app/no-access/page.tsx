import type { Metadata } from 'next';
import { logoutAction } from '../admin/actions';

export const metadata: Metadata = { title: 'No access' };

export default function NoAccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">
          No access to the admin panel
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Your account is signed in but doesn't have an admin or operations role.
        </p>
        <form action={logoutAction} className="mt-6">
          <button
            type="submit"
            className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-white shadow-float hover:bg-ink-soft"
          >
            Log out
          </button>
        </form>
      </div>
    </main>
  );
}
