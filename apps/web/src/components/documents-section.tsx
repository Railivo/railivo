import { can, DOCUMENT_OWNER_AREAS, type DocumentDto, type DocumentOwner } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { DocumentsCard } from './documents-card';

/** KYC and other documents on a customer, agent or leaseholder (docs/PLAN.md 5.11). */
export async function DocumentsSection({
  ownerType,
  ownerId,
  revalidate,
}: {
  ownerType: DocumentOwner;
  ownerId: string;
  /** The page to refresh after a change. */
  revalidate: string;
}) {
  const { user } = await requireAdminUser();
  const area = DOCUMENT_OWNER_AREAS[ownerType];
  if (!can(user.permissions, area, 'VIEW')) return null;
  const documents = await adminFetch<DocumentDto[]>(
    `/documents?ownerType=${ownerType}&ownerId=${ownerId}`,
  ).catch(() => [] as DocumentDto[]);
  return (
    <DocumentsCard
      ownerType={ownerType}
      ownerId={ownerId}
      documents={documents}
      canEdit={can(user.permissions, area, 'EDIT')}
      canRemoveAny={can(user.permissions, area, 'FULL')}
      userId={user.id}
      revalidate={revalidate}
    />
  );
}
