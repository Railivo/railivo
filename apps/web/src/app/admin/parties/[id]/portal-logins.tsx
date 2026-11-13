'use client';

import type { PortalUserDto } from '@railivo/shared';
import { Check, Copy } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { FormAlert, SubmitButton, TextField } from '@/components/form';
import { Hint } from '@/components/hint';
import { Badge, buttonClass, Card } from '@/components/ui';
import {
  addPortalLoginAction,
  type LoginOwner,
  type PortalLoginState,
  resetPortalLoginAction,
  setPortalLoginActiveAction,
} from './portal-actions';

const WORDS = {
  PARTY: {
    title: 'Customer logins',
    hint: 'People at this customer who can sign in to see their own bilties: what is booked, on the train, delivered and what they owe. They never see other customers or office pages.',
    none: 'No one at this customer can sign in yet.',
    sees: "They see only this customer's bilties.",
  },
  LEASEHOLDER: {
    title: 'Leaseholder logins',
    hint: 'People at this leaseholder who can sign in to see the work given to them and the loads on their leases. Never your customers, freight or To Pay, unless you share a customer on a piece of work.',
    none: 'No one at this leaseholder can sign in yet.',
    sees: 'They see only the work and loads given to this leaseholder.',
  },
} as const;

/** Shown once after a login is made or reset, for the office to pass on. */
function NewPassword({ s }: { s: PortalLoginState }) {
  const [copied, setCopied] = useState(false);
  if (!s.temporaryPassword) return null;
  return (
    <div role="status" className="rounded-2xl bg-green-50 p-4 text-sm text-green-900">
      <p>
        Give these to the customer. The password is shown only now; they choose their own when they
        first sign in at this website’s Login page.
      </p>
      <p className="mt-2">
        Email <strong>{s.email}</strong>
      </p>
      <p className="mt-1 flex items-center gap-2">
        Password{' '}
        <code className="rounded bg-white px-2 py-0.5 text-base font-bold">
          {s.temporaryPassword}
        </code>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(s.temporaryPassword ?? '');
            setCopied(true);
          }}
          className="inline-flex items-center gap-1 text-xs font-semibold text-green-800"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </p>
    </div>
  );
}

/**
 * Customer logins (decision 0038) or leaseholder logins (decision 0041): people who can sign in and see their own
 * bilties. Only staff who manage users can add, reset or switch them off.
 */
export function PortalLogins({
  owner,
  users,
  canManage,
}: {
  owner: LoginOwner;
  users: PortalUserDto[];
  canManage: boolean;
}) {
  const [added, add] = useActionState<PortalLoginState, FormData>(
    addPortalLoginAction.bind(null, owner),
    {},
  );
  const [shown, setShown] = useState<PortalLoginState>({});
  const [pending, start] = useTransition();
  const result = shown.temporaryPassword ? shown : added;
  const words = WORDS[owner.kind];

  return (
    <Card className="mt-6 max-w-3xl p-6">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="font-semibold text-ink">{words.title}</h2>
        <Hint>{words.hint}</Hint>
      </div>
      <div className="space-y-4">
        <NewPassword s={result} />
        {shown.error ? <FormAlert state={shown} /> : null}
        {users.length ? (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
            {users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{u.name}</span>
                  <span className="text-xs text-slate-500">
                    {u.email}
                    {u.phone ? ` · ${u.phone}` : ''}
                  </span>
                </span>
                {!u.isActive ? (
                  <Badge>Switched off</Badge>
                ) : u.mustChangePassword ? (
                  <Badge tone="amber">Not signed in yet</Badge>
                ) : (
                  <Badge tone="green">Active</Badge>
                )}
                {canManage ? (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        start(async () => setShown(await resetPortalLoginAction(owner, u.id)))
                      }
                      className={buttonClass('secondary')}
                      title="Makes a new temporary password and signs them out everywhere"
                    >
                      New password
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        start(async () =>
                          setShown(await setPortalLoginActiveAction(owner, u.id, !u.isActive)),
                        )
                      }
                      className={buttonClass('secondary')}
                      title={
                        u.isActive
                          ? 'Stops this login from signing in and ends their sessions'
                          : 'Lets this login sign in again'
                      }
                    >
                      {u.isActive ? 'Switch off' : 'Switch on'}
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">{words.none}</p>
        )}
        {canManage ? (
          <form action={add} className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <FormAlert state={{ error: added.error }} />
            </div>
            <TextField label="Name" name="name" required state={added} />
            <TextField label="Email" name="email" type="email" required state={added} />
            <TextField label="Mobile (optional)" name="phone" type="tel" state={added} />
            <div className="sm:col-span-3">
              <SubmitButton
                pendingText="Adding…"
                hint={`Makes a login for this person with a temporary password, shown once here for you to pass on. ${words.sees}`}
              >
                Add login
              </SubmitButton>
            </div>
          </form>
        ) : null}
      </div>
    </Card>
  );
}
