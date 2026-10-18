import type { StationDto } from '@railivo/shared';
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

export const metadata: Metadata = { title: 'Stations' };

export default async function StationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const stations = await adminFetch<StationDto[]>(
    `/stations${q ? `?search=${encodeURIComponent(q)}` : ''}`,
  );

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Stations"
        description="Railway stations whose parcel offices Railivo uses. Each belongs to a city."
        actions={<LinkButton href="/admin/stations/new">Add station</LinkButton>}
      />
      <SearchForm defaultValue={q} placeholder="Search code, name or city" />

      {stations.length === 0 ? (
        <EmptyState title={q ? 'No stations match your search' : 'No stations yet'}>
          {q ? null : (
            <>
              Add them one by one, or{' '}
              <Link href="/admin/rates/import" className="font-medium text-brand-700">
                import your rate chart
              </Link>{' '}
              to create them automatically.
            </>
          )}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Name</Th>
              <Th>City</Th>
              <Th>Agents</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {stations.map((station) => (
              <tr key={station.id}>
                <Td className="font-mono font-semibold">{station.code}</Td>
                <Td>{station.name}</Td>
                <Td>
                  {station.city}
                  {station.state ? <span className="text-slate-400">, {station.state}</span> : null}
                </Td>
                <Td>
                  {station.agentCount > 0 ? (
                    station.agentCount
                  ) : (
                    <Badge tone="amber">No agent</Badge>
                  )}
                </Td>
                <Td>
                  {station.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                </Td>
                <Td className="text-right">
                  <Link
                    href={`/admin/stations/${station.id}`}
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
      <p className="mt-3 text-xs text-slate-500">{stations.length} stations</p>
    </div>
  );
}
