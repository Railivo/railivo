import type { AgentDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { LeaseholderForm } from '../leaseholder-form';

export const metadata: Metadata = { title: 'Add leaseholder' };

export default async function NewLeaseholderPage() {
  const agents = await adminFetch<AgentDto[]>('/agents');
  return (
    <>
      <PageHeader
        title="Add leaseholder"
        back={{ href: '/admin/leaseholders', label: 'Leaseholders' }}
      />
      <LeaseholderForm agents={agents} />
    </>
  );
}
