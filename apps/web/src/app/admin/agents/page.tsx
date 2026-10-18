import type { AgentDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Agents' };

export default async function AgentsPage() {
  const agents = await adminFetch<AgentDto[]>('/agents');

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Agents"
        description="The people who receive, hold, load and hand over parcels at each station."
        actions={<LinkButton href="/admin/agents/new">Add agent</LinkButton>}
      />
      {agents.length === 0 ? (
        <EmptyState title="No agents yet">
          A route can only be booked when there's an agent at both stations.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Agent</Th>
              <Th>Phone</Th>
              <Th>Stations</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {agents.map((agent) => (
              <tr key={agent.id}>
                <Td>
                  <p className="font-medium text-slate-900">{agent.name}</p>
                  {agent.contactName ? (
                    <p className="text-xs text-slate-500">{agent.contactName}</p>
                  ) : null}
                </Td>
                <Td>
                  <a href={`tel:${agent.phone}`} className="hover:underline">
                    {agent.phone}
                  </a>
                </Td>
                <Td>
                  {agent.stations.length === 0 ? (
                    <Badge tone="amber">None</Badge>
                  ) : (
                    <span className="font-mono text-xs">
                      {agent.stations.map((s) => s.code).join(', ')}
                    </span>
                  )}
                </Td>
                <Td>
                  {agent.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                </Td>
                <Td className="text-right">
                  <Link
                    href={`/admin/agents/${agent.id}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    Edit
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
