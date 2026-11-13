'use client';

import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  NOTIFICATION_EVENT_LABELS,
  NOTIFICATION_EVENTS,
  NOTIFICATION_LANGUAGE_LABELS,
  NOTIFICATION_LANGUAGES,
  NOTIFICATION_PLACEHOLDERS,
  type NotificationSettingsDto,
  STAFF_DIGEST_HOURS,
} from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { saveNotificationsAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50';

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
      <legend className="px-1 text-sm font-semibold text-slate-900">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Settings → Notifications: on/off, language, who hears about which step, and the wording. */
export function NotificationsForm({
  settings,
  canEdit,
}: {
  settings: NotificationSettingsDto;
  canEdit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveNotificationsAction, {});
  const off = !canEdit;
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5">
      <FormAlert state={state} />

      <Panel title="Sending">
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={settings.enabled}
            disabled={off}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Send messages to consignors and consignees
            <span className="block text-xs text-slate-500">
              By WhatsApp, or SMS when the number isn’t on WhatsApp. Off: nothing is sent or
              recorded.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            name="deliveryOtp"
            defaultChecked={settings.deliveryOtp}
            disabled={off}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Deliver only with a code
            <span className="block text-xs text-slate-500">
              When a parcel is ready for collection or out for delivery, the consignee gets a
              4-digit code (by WhatsApp, SMS, or a voice call if neither reaches them). Delivering
              needs that code. Agents can’t skip it; ops or an admin can, with a note, which is
              recorded.
            </span>
            {errors.deliveryOtp ? (
              <span className="mt-1 block text-sm text-red-600">{errors.deliveryOtp}</span>
            ) : null}
          </span>
        </label>
        <label className="block max-w-xs text-sm font-medium text-slate-700">
          Language
          <select name="language" defaultValue={settings.language} disabled={off} className={input}>
            {NOTIFICATION_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {NOTIFICATION_LANGUAGE_LABELS[l]}
              </option>
            ))}
          </select>
        </label>
      </Panel>

      <Panel title="Morning task digest for staff">
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            name="staffDigest"
            defaultChecked={settings.staffDigest.enabled}
            disabled={off}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Send each person their tasks every morning
            <span className="block text-xs text-slate-500">
              One message a day to everyone in the office with a mobile on their login and at least
              one open task: how many are open, overdue and due today, with a link to the task list.
              Separate from customer messages.
            </span>
          </span>
        </label>
        <label className="block max-w-xs text-sm font-medium text-slate-700">
          Send at
          <select
            name="staffDigestHour"
            defaultValue={String(settings.staffDigest.hour)}
            disabled={off}
            className={input}
          >
            {STAFF_DIGEST_HOURS.map((h) => (
              <option key={h} value={h}>
                {h}:00 am
              </option>
            ))}
          </select>
          {errors['staffDigest.hour'] ? (
            <span className="mt-1 block text-sm text-red-600">{errors['staffDigest.hour']}</span>
          ) : null}
        </label>
      </Panel>

      <Panel title="Who hears about each step">
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Step</th>
                <th className="px-3 py-2 text-center">Consignor</th>
                <th className="px-3 py-2 text-center">Consignee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {NOTIFICATION_EVENTS.map((e) => (
                <tr key={e}>
                  <td className="px-3 py-2 text-slate-800">{NOTIFICATION_EVENT_LABELS[e]}</td>
                  {(['consignor', 'consignee'] as const).map((who) => (
                    <td key={who} className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        name={`${e}:${who}`}
                        defaultChecked={settings.events[e][who]}
                        disabled={off}
                        aria-label={`${NOTIFICATION_EVENT_LABELS[e]}: tell the ${who}`}
                        className="h-4 w-4"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          A party without a valid Indian mobile on the bilty gets no message.
        </p>
      </Panel>

      <Panel title="Wording">
        <p className="text-sm text-slate-500">
          Change any message in your own words. Empty a box to go back to Railivo’s wording. Before
          messages go out, each one is registered with WhatsApp and for SMS (DLT) with the same
          words, so keep changes few once you are live.
        </p>
        <p className="text-xs text-slate-500">
          You can use:{' '}
          {NOTIFICATION_PLACEHOLDERS.map((p, i) => (
            <span key={p.name}>
              {i ? ', ' : ''}
              <code className="text-brand-700">{`{${p.name}}`}</code> ({p.label})
            </span>
          ))}
        </p>
        {NOTIFICATION_EVENTS.map((e) => (
          <details
            key={e}
            className="rounded-xl border border-slate-200 p-3"
            open={NOTIFICATION_LANGUAGES.some((l) => errors[`templates.${e}.${l}`])}
          >
            <summary className="cursor-pointer text-sm font-medium text-slate-800">
              {NOTIFICATION_EVENT_LABELS[e]}
              {settings.customised[e].length ? (
                <span className="ml-2 text-xs text-brand-700">your wording</span>
              ) : null}
            </summary>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {NOTIFICATION_LANGUAGES.map((l) => (
                <label key={l} className="block text-sm font-medium text-slate-700">
                  {NOTIFICATION_LANGUAGE_LABELS[l]}
                  <textarea
                    name={`${e}:${l}`}
                    rows={3}
                    maxLength={900}
                    defaultValue={settings.templates[e][l]}
                    placeholder={DEFAULT_NOTIFICATION_TEMPLATES[e][l]}
                    disabled={off}
                    className={input}
                  />
                  {errors[`templates.${e}.${l}`] ? (
                    <span className="mt-1 block text-sm text-red-600">
                      {errors[`templates.${e}.${l}`]}
                    </span>
                  ) : null}
                </label>
              ))}
            </div>
          </details>
        ))}
      </Panel>

      {canEdit ? (
        <SubmitButton
          pendingText="Saving…"
          hint="Applies to steps from now on. Messages already in a bilty's log stay as they were sent."
        >
          Save notifications
        </SubmitButton>
      ) : null}
    </form>
  );
}
