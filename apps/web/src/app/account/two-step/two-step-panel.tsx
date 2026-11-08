'use client';

import type { TwoStepStatus } from '@railivo/shared';
import { useActionState, useState, useTransition } from 'react';
import { FormAlert, SubmitButton, TextField } from '@/components/form';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import {
  beginTwoStepAction,
  disableTwoStepAction,
  type EnabledState,
  enableTwoStepAction,
  type SetupState,
} from './actions';

/** Set up, see or turn off two-step sign-in for one's own account (decision 0027). */
export function TwoStepPanel({ status, home }: { status: TwoStepStatus; home: string }) {
  if (status.enabled) return <Enabled status={status} home={home} />;
  return <SetUp status={status} />;
}

function SetUp({ status }: { status: TwoStepStatus }) {
  const [setup, setSetup] = useState<SetupState>({});
  const [pending, start] = useTransition();
  const [state, action] = useActionState<EnabledState, FormData>(enableTwoStepAction, {});

  if (state.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} home={state.home} />;

  if (!setup.secret) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          After your password, Railivo will ask for a 6-digit code from an app on your phone, such
          as Google Authenticator or Microsoft Authenticator. Someone who learns your password still
          can’t sign in without your phone.
        </p>
        {status.setupRequired ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Your company requires this for admin staff. Set it up to continue.
          </p>
        ) : null}
        {setup.error ? <FormAlert state={setup} /> : null}
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setSetup(await beginTwoStepAction()))}
          className={`${buttonClass('primary')} w-full`}
        >
          {pending ? 'Starting…' : 'Set up two-step sign-in'}
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
        <li>Open your authenticator app and add an account.</li>
        <li>
          Scan this code:
          <div
            className="mt-2 w-44 rounded-xl bg-white p-2 ring-1 ring-slate-200"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG made on our server from our own link
            dangerouslySetInnerHTML={{ __html: setup.qrSvg ?? '' }}
          />
          <span className="mt-2 block text-xs text-slate-500">
            Can’t scan? Type this key instead:{' '}
            <code className="break-all font-mono text-slate-800">{setup.secret}</code>
          </span>
        </li>
        <li>Type the 6-digit code the app now shows.</li>
      </ol>
      <TextField
        label="Code from the app"
        name="code"
        inputMode="numeric"
        placeholder="6 digits"
        state={state}
      />
      <SubmitButton pendingText="Checking…">Turn on two-step sign-in</SubmitButton>
    </form>
  );
}

/** Shown once, right after turning it on. */
function RecoveryCodes({ codes, home }: { codes: string[]; home?: string }) {
  return (
    <div className="space-y-4">
      <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
        Two-step sign-in is on. Your other devices were signed out.
      </p>
      <p className="text-sm text-slate-700">
        Save these recovery codes somewhere safe, away from your phone (print them or write them
        down). Each one works once if you lose your phone.{' '}
        <strong>They won’t be shown again.</strong>
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 font-mono text-sm text-slate-900">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <a href={home ?? '/'} className={`${buttonClass('primary')} w-full`}>
        I’ve saved them, continue
      </a>
    </div>
  );
}

function Enabled({ status, home }: { status: TwoStepStatus; home: string }) {
  const [state, action] = useActionState<FormState, FormData>(disableTwoStepAction, {});
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
        Two-step sign-in is on. {status.recoveryCodesLeft} recovery{' '}
        {status.recoveryCodesLeft === 1 ? 'code' : 'codes'} left.
      </p>
      {status.recoveryCodesLeft <= 2 ? (
        <p className="text-sm text-amber-800">
          You are running out of recovery codes. To get new ones, ask an administrator to reset your
          two-step sign-in, then set it up again.
        </p>
      ) : null}
      {status.companyRequires ? (
        <p className="text-sm text-slate-600">
          Your company requires it for admin staff, so it can’t be turned off. Lost your phone? An
          administrator can reset it.
        </p>
      ) : (
        <details className="rounded-xl border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">
            Turn it off
          </summary>
          <form action={action} className="mt-3 space-y-3">
            <FormAlert state={state} />
            <TextField label="Your password" name="password" type="password" state={state} />
            <TextField label="Code from the app" name="code" inputMode="numeric" state={state} />
            <SubmitButton variant="danger" pendingText="Turning off…">
              Turn off two-step sign-in
            </SubmitButton>
          </form>
        </details>
      )}
      <a href={home} className="block text-center text-sm font-semibold text-ink underline">
        Back to Railivo
      </a>
    </div>
  );
}
