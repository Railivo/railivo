import { type PublicPlanDto, TRIAL_DAYS } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/brand';
import { apiFetch } from '@/lib/api';
import { SignupForm } from './signup-form';

export const metadata: Metadata = {
  title: 'Use Railivo for your company',
  description: 'Run your parcel and logistics business on Railivo. Start with a free trial.',
};

/** A logistics company asks to use Railivo (decision 0074). */
export default async function SignupPage() {
  const plans = await apiFetch<PublicPlanDto[]>('/public/plans').catch(() => [] as PublicPlanDto[]);
  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-6">
      <Link href="/" aria-label="Railivo home">
        <Logo size={32} />
      </Link>
      <h1 className="animate-blur-in mt-10 text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
        Run your logistics business on Railivo
      </h1>
      <p className="animate-fade mt-3 mb-8 max-w-2xl text-slate-600 [animation-delay:120ms]">
        Bilties, loads, tracking, deliveries, To Pay, accounts and a customer portal, in one place.
        Choose a plan and tell us about your company. We look at every request and call you; once
        approved, you start with {TRIAL_DAYS} days free.
      </p>
      {plans.length ? (
        <SignupForm plans={plans} />
      ) : (
        <p className="text-slate-600">Sign-up is not open right now. Please try again later.</p>
      )}
    </main>
  );
}
