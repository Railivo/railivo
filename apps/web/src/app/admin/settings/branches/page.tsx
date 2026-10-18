import { type BranchDto, stateByCode } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';

export const metadata: Metadata = { title: 'Branches' };

export default async function BranchesPage() {
  const [branches, canEdit] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    canEditSettings(),
  ]);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Branches"
        description="Each branch issues bilties under its own GSTIN and number series."
        actions={
          canEdit ? <LinkButton href="/admin/settings/branches/new">Add branch</LinkButton> : null
        }
      />
      {branches.length === 0 ? (
        <EmptyState title="No branches yet">
          Add at least one branch (e.g. Rajkot) before creating bilties.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Branch</Th>
              <Th>State</Th>
              <Th>GSTIN</Th>
              <Th>Status</Th>
              {canEdit ? <Th /> : null}
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => (
              <tr key={b.id}>
                <Td className="font-mono font-semibold">{b.code}</Td>
                <Td>
                  {b.name}
                  <span className="block text-xs text-slate-500">{b.city}</span>
                </Td>
                <Td>{stateByCode(b.stateCode)?.name ?? b.stateCode}</Td>
                <Td className="font-mono text-xs">
                  {b.gstin ?? <Badge tone="amber">Not set</Badge>}
                </Td>
                <Td>{b.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</Td>
                {canEdit ? (
                  <Td className="text-right">
                    <Link
                      href={`/admin/settings/branches/${b.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      Edit
                    </Link>
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
