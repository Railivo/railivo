import type { PartyDto, PortalUserDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocumentsSection } from '@/components/documents-section';
import { LedgerLink } from '@/components/ledger-link';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { userCan } from '@/lib/session';
import { PartyForm } from '../party-form';
import { PortalActivity } from './portal-activity';
import { PortalLogins } from './portal-logins';

export const metadata: Metadata = { title: 'Edit party' };

export default async function EditPartyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fields = await customFieldsFor('PARTY');
  const party = await adminFetch<PartyDto>(`/parties/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const [logins, canManage] = await Promise.all([
    adminFetch<PortalUserDto[]>(`/parties/${id}/portal-users`).catch(() => [] as PortalUserDto[]),
    userCan('users', 'EDIT'),
  ]);
  return (
    <>
      <PageHeader
        title={party.name}
        back={{ href: '/admin/parties', label: 'Customers' }}
        actions={<LedgerLink partyId={id} />}
      />
      <PartyForm party={party} fields={fields} />
      <PortalLogins owner={{ kind: 'PARTY', id }} users={logins} canManage={canManage} />
      <PortalActivity partyId={id} />
      <DocumentsSection ownerType="PARTY" ownerId={id} revalidate={`/admin/parties/${id}`} />
    </>
  );
}
