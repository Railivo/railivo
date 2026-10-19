import type { Metadata } from 'next';
import Link from 'next/link';
import { after, connection } from 'next/server';
import { wakeApi } from '@/lib/api';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Staff login' };

export default async function LoginPage() {
  // Render per request so the API starts waking while the visitor types their password.
  await connection();
  after(wakeApi);

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="block text-center text-2xl font-bold text-brand-900">
          Railivo
        </Link>
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-lg font-semibold text-slate-900">Staff and agent login</h1>
          <p className="mt-1 text-sm text-slate-500">For Railivo staff and partner agents.</p>
          <div className="mt-6">
            <LoginForm />
          </div>
        </div>
      </div>
    </main>
  );
}
