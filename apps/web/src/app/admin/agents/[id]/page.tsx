import type { AgentDto, StationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocumentsSection } from '@/components/documents-section';
import { LedgerLink } from '@/components/ledger-link';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { AgentForm } from '../agent-form';

export const metadata: Metadata = { title: 'Edit agent' };

export default async function EditAgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fields = await customFieldsFor('AGENT');
  const [agent, stations] = await Promise.all([
    adminFetch<AgentDto>(`/agents/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<StationDto[]>('/stations'),
  ]);

  return (
    <>
      <PageHeader
        title={agent.name}
        back={{ href: '/admin/agents', label: 'Agents' }}
        actions={<LedgerLink agentId={id} />}
      />
      <AgentForm agent={agent} stations={stations} fields={fields} />
      <DocumentsSection ownerType="AGENT" ownerId={id} revalidate={`/admin/agents/${id}`} />
    </>
  );
}
