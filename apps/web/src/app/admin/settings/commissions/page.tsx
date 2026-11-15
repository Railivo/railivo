import {
  COMMISSION_EARNER_LABELS,
  type CommissionOptionsDto,
  type CommissionRuleDto,
  commissionRateText,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { RuleForm } from './rule-form';

export const metadata: Metadata = { title: 'Commissions' };

export default async function CommissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const [{ edit }, rules, canEdit] = await Promise.all([
    searchParams,
    adminFetch<CommissionRuleDto[]>('/commission-rules'),
    canEditSettings(),
  ]);
  const options = canEdit
    ? await adminFetch<CommissionOptionsDto>('/commission-rules/options')
    : null;
  const editing = rules.find((r) => r.id === edit);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Commissions"
        description="What agents and staff earn on each bilty. A commission is earned when the bilty is delivered. When more than one rule fits, the most specific wins: a rule for a named person beats one for all, and a rule for a named customer beats one for every customer."
        actions={
          <LinkButton
            href="/admin/reports/commissions"
            variant="secondary"
            hint="Opens the report of what each agent and staff member has earned, for any period."
          >
            Commissions earned
          </LinkButton>
        }
      />
      {rules.length === 0 ? (
        <EmptyState title="No commission rules yet">
          Nobody earns commission until you add a rule.
        </EmptyState>
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Rule</Th>
                <Th>Who earns</Th>
                <Th>Customer</Th>
                <Th>Rate</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <Td>{r.name}</Td>
                  <Td>
                    {r.earnerRef?.name ?? 'All'}
                    <span className="block text-xs text-slate-500">
                      {COMMISSION_EARNER_LABELS[r.earner]}
                    </span>
                  </Td>
                  <Td>{r.party?.name ?? 'Every customer'}</Td>
                  <Td>{commissionRateText(r.basis, r.value)}</Td>
                  <Td>
                    {r.isActive ? <Badge tone="green">In use</Badge> : <Badge>Stopped</Badge>}
                  </Td>
                  <Td>
                    {canEdit ? (
                      <Link
                        href={`/admin/settings/commissions?edit=${r.id}`}
                        className="text-sm font-medium text-brand-700 hover:underline"
                      >
                        Edit
                      </Link>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {options ? <RuleForm key={editing?.id ?? 'new'} rule={editing} options={options} /> : null}
    </div>
  );
}
