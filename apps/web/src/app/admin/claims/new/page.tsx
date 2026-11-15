import type { BiltyDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { RaiseClaimForm } from '../claim-forms';

export const metadata: Metadata = { title: 'Raise a claim' };

export default async function NewClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ bilty?: string }>;
}) {
  await requirePermission(['bilties', 'EDIT']);
  const { bilty: biltyId } = await searchParams;
  if (!biltyId) notFound();
  const bilty = await adminFetch<BiltyDto>(`/bilties/${encodeURIComponent(biltyId)}`).catch(
    (error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    },
  );
  return (
    <>
      <PageHeader
        title="Raise a claim"
        description={`Damage, shortage or loss on bilty ${bilty.number}, for ${bilty.consignor.name} → ${bilty.consignee.name}.`}
        back={{ href: `/admin/bilties/${bilty.id}`, label: bilty.number }}
      />
      <RaiseClaimForm biltyId={bilty.id} />
    </>
  );
}
