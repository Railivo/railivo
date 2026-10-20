import { CREDIT_CYCLE_LABELS, type PartyDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  EmptyState,
  LinkButton,
  PageHeader,
  SearchForm,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Customers' };

export default async function PartiesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; credit?: string }>;
}) {
  const { q, credit } = await searchParams;
  const query = new URLSearchParams();
  if (q) query.set('search', q);
  if (credit === '1') query.set('credit', '1');
  const parties = await adminFetch<PartyDto[]>(`/parties${query.size ? `?${query}` : ''}`);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Customers"
        description="Your customer master: consignors and consignees. Customers are also saved automatically from bilties; mark credit (TBB) customers here."
        actions={<LinkButton href="/admin/parties/new">Add customer</LinkButton>}
      />
      <SearchForm defaultValue={q} placeholder="Search name, mobile, GSTIN or city">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="credit"
            value="1"
            defaultChecked={credit === '1'}
            className="h-4 w-4 rounded border-slate-300"
          />
          Credit customers only
        </label>
      </SearchForm>
      {parties.length === 0 ? (
        <EmptyState title={q || credit ? 'No customers match' : 'No customers yet'}>
          {q || credit ? null : 'They are added automatically when you create bilties.'}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Customer</Th>
              <Th>Mobile</Th>
              <Th>GSTIN</Th>
              <Th>Credit</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {parties.map((p) => (
              <tr key={p.id}>
                <Td>
                  <p className="font-medium text-slate-900">{p.name}</p>
                  {p.city ? <p className="text-xs text-slate-500">{p.city}</p> : null}
                </Td>
                <Td>{p.mobile ?? '–'}</Td>
                <Td className="font-mono text-xs">{p.gstin ?? '–'}</Td>
                <Td>
                  {p.isCreditCustomer && p.creditCycle ? (
                    <Badge tone="blue">TBB · {CREDIT_CYCLE_LABELS[p.creditCycle]}</Badge>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td className="text-right">
                  <Link
                    href={`/admin/parties/${p.id}`}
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
