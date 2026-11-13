import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader } from '@/components/ui';
import { QuickLookupForm } from './quick-form';

export const metadata: Metadata = { title: 'Quick bilty' };

export default function QuickBiltyPage() {
  return (
    <div className="max-w-xl">
      <PageHeader
        title="Quick bilty"
        description="For a customer who has booked before: type their mobile or GSTIN, check the packages and weight, press Enter, and the bilty prints."
        back={{ href: '/admin/bilties', label: 'Bilties' }}
      />
      <Card className="p-6">
        <QuickLookupForm />
      </Card>
      <ol className="mt-6 space-y-1 text-sm text-slate-600">
        <li>1. Enter finds their last booking and opens a new bilty like it, dated today.</li>
        <li>2. The cursor starts on packages. Tab through anything that changed.</li>
        <li>3. Enter saves it and opens the print, ready for the next customer.</li>
      </ol>
      <p className="mt-4 text-sm text-slate-500">
        New customer?{' '}
        <Link href="/admin/bilties/new" className="font-medium text-brand-700">
          Start a full bilty
        </Link>
        .
      </p>
    </div>
  );
}
