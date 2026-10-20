'use client';

import { useActionState } from 'react';
import { type LoginState, loginAction } from './actions';

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      ) : null}

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-slate-700">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.email}
          className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-ink shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5"
        />
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-slate-700">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-ink shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white shadow-float transition hover:bg-ink-soft active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
