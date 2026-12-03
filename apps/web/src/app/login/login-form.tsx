'use client';

import { useActionState } from 'react';
import { type LoginState, loginAction, twoStepAction } from './actions';

export function LoginForm({ ownSite = false }: { ownSite?: boolean }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  if (state.challenge) return <TwoStepForm key={state.challenge} start={state} />;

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

      {ownSite ? null : (
        <details open={Boolean(state.company)} className="text-sm">
          <summary className="cursor-pointer text-slate-600">
            Signing in to another company?
          </summary>
          <label htmlFor="company" className="mt-2 block text-sm font-medium text-slate-700">
            Company code
          </label>
          <input
            id="company"
            name="company"
            autoComplete="organization"
            autoCapitalize="none"
            defaultValue={state.company}
            placeholder="e.g. shah-cargo"
            className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-ink shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5"
          />
          <span className="mt-1 block text-xs text-slate-500">
            The code your company was given when it joined Railivo.
          </span>
        </details>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white shadow-float transition hover:bg-ink-soft active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
      {ownSite ? null : (
        <p className="text-center text-sm text-slate-600">
          Run a logistics company?{' '}
          <a href="/signup" className="font-semibold text-ink underline">
            Use Railivo
          </a>
        </p>
      )}
    </form>
  );
}

/** After the password: a code from the authenticator app (decision 0027). */
function TwoStepForm({ start }: { start: LoginState }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(twoStepAction, start);
  if (!state.challenge) {
    // Took too long: back to the password.
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error ?? 'Sign in again.'}
        </p>
        <a href="/login" className="block text-center text-sm font-semibold text-ink underline">
          Sign in again
        </a>
      </div>
    );
  }
  return (
    <form action={formAction} className="space-y-5">
      {state.error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      ) : null}
      <input type="hidden" name="challenge" value={state.challenge} />
      <div>
        <label htmlFor="code" className="block text-sm font-medium text-slate-700">
          Code from your authenticator app
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          maxLength={9}
          placeholder="6 digits"
          className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.3em] text-ink shadow-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-black/5"
        />
        <p className="mt-2 text-xs text-slate-500">
          Lost your phone? Type one of your recovery codes instead.
        </p>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white shadow-float transition hover:bg-ink-soft active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? 'Checking…' : 'Sign in'}
      </button>
    </form>
  );
}
