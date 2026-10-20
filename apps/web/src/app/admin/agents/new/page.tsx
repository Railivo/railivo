import type { StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { customFieldsFor } from '@/lib/custom-fields';
import { AgentForm } from '../agent-form';

export const metadata: Metadata = { title: 'Add agent' };

export default async function NewAgentPage() {
  const [stations, fields] = await Promise.all([
    adminFetch<StationDto[]>('/stations'),
    customFieldsFor('AGENT'),
  ]);
  return (
    <>
      <PageHeader title="Add agent" back={{ href: '/admin/agents', label: 'Agents' }} />
      <AgentForm stations={stations} fields={fields} />
    </>
  );
}
