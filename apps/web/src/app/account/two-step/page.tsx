import type { TwoStepStatus } from '@railivo/shared';
import type { Metadata } from 'next';
import { logoutAction } from '@/app/admin/actions';
import { AuthFrame } from '@/components/auth-frame';
import { apiFetch } from '@/lib/api';
import { homePathFor, requireUser } from '@/lib/session';
import { TwoStepPanel } from './two-step-panel';

export const metadata: Metadata = { title: 'Two-step sign-in' };

export default async function TwoStepPage() {
  const { user, accessToken } = await requireUser('/account/two-step');
  const status = await apiFetch<TwoStepStatus>('/auth/two-step', { accessToken });
  return (
    <AuthFrame
      title="Two-step sign-in"
      description={`${user.name}: a code from your phone, as well as your password.`}
      footer={
        <form action={logoutAction}>
          <button type="submit" className="text-sm text-slate-500 hover:text-ink">
            Log out
          </button>
        </form>
      }
    >
      <TwoStepPanel status={status} home={homePathFor(user)} />
    </AuthFrame>
  );
}
