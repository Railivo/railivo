import type { Metadata } from 'next';
import { after, connection } from 'next/server';
import { AuthFrame } from '@/components/auth-frame';
import { wakeApi } from '@/lib/api';
import { currentSite } from '@/lib/site';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  // Render per request so the API starts waking while the visitor types their password.
  await connection();
  after(wakeApi);
  const site = await currentSite();

  return (
    <AuthFrame
      brand={site.brand}
      title="Welcome back"
      description="Staff, agents and business customers, sign in to continue."
    >
      <LoginForm ownSite={Boolean(site.brand)} />
    </AuthFrame>
  );
}
