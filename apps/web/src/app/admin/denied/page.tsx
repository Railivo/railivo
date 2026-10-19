import { PERMISSION_AREA_INFO, type PermissionArea } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoPermission, PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'No access' };

export default async function DeniedPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string }>;
}) {
  const { area } = await searchParams;
  const info =
    area && area in PERMISSION_AREA_INFO ? PERMISSION_AREA_INFO[area as PermissionArea] : null;
  return (
    <>
      <PageHeader title="No access" />
      <NoPermission>
        Your role doesn&apos;t include {info ? info.label.toLowerCase() : 'this page'}. Ask an admin
        to change your access in Settings → Users.{' '}
        <Link href="/admin" className="font-medium text-brand-700">
          Back to overview
        </Link>
      </NoPermission>
    </>
  );
}
