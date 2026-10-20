import type { Metadata } from 'next';
import { logoutAction } from '@/app/admin/actions';
import { AuthFrame } from '@/components/auth-frame';
import { requireUser } from '@/lib/session';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: 'Set your password' };

export default async function PasswordPage() {
  const { user } = await requireUser('/account/password');
  return (
    <AuthFrame
      title={user.mustChangePassword ? 'Set your own password' : 'Change your password'}
      description={
        user.mustChangePassword
          ? `Welcome, ${user.name}. Before you start, replace the temporary password you were given.`
          : 'You will stay logged in here; other devices will be logged out.'
      }
      footer={
        <form action={logoutAction}>
          <button type="submit" className="text-sm text-slate-500 hover:text-ink">
            Log out
          </button>
        </form>
      }
    >
      <PasswordForm />
    </AuthFrame>
  );
}
