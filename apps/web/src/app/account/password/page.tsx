import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/app/admin/actions';
import { requireUser } from '@/lib/session';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: 'Set your password' };

export default async function PasswordPage() {
  const { user } = await requireUser('/account/password');
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="block text-center text-2xl font-bold text-brand-900">
          Railivo
        </Link>
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-lg font-semibold text-slate-900">
            {user.mustChangePassword ? 'Set your own password' : 'Change your password'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user.mustChangePassword
              ? `Welcome, ${user.name}. Before you start, replace the temporary password you were given.`
              : 'You will stay logged in here; other devices will be logged out.'}
          </p>
          <div className="mt-6">
            <PasswordForm />
          </div>
        </div>
        <form action={logoutAction} className="mt-4 text-center">
          <button type="submit" className="text-sm text-slate-500 hover:text-slate-800">
            Log out
          </button>
        </form>
      </div>
    </main>
  );
}
