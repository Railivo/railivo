import type { Metadata } from 'next';
import { after, connection } from 'next/server';
import { AuthFrame } from '@/components/auth-frame';
import { wakeApi } from '@/lib/api';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Staff login' };

export default async function LoginPage() {
  // Render per request so the API starts waking while the visitor types their password.
  await connection();
  after(wakeApi);

  return (
    <AuthFrame title="Welcome back" description="Staff and partner agents, sign in to continue.">
      <LoginForm />
    </AuthFrame>
  );
}
