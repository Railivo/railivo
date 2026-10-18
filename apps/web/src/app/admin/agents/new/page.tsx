import type { StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { AgentForm } from '../agent-form';

export const metadata: Metadata = { title: 'Add agent' };

export default async function NewAgentPage() {
  const stations = await adminFetch<StationDto[]>('/stations');
  return (
    <>
      <PageHeader title="Add agent" back={{ href: '/admin/agents', label: 'Agents' }} />
      <AgentForm stations={stations} />
    </>
  );
}
