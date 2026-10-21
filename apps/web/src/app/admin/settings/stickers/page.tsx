import type { CompanyProfileDto, StickerSettings } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { StickerEditor } from './sticker-editor';

export const metadata: Metadata = { title: 'Marking stickers' };

export default async function StickerSettingsPage() {
  const [settings, company, canEdit] = await Promise.all([
    adminFetch<StickerSettings>('/settings/stickers'),
    adminFetch<CompanyProfileDto>('/settings/company'),
    canEditSettings(),
  ]);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Marking stickers"
        description="Design what is printed on the stickers you put on each package. Mix your own text with fields in curly brackets, e.g. {to_code}/{mark}/{dest_pkgs}/{agent} prints MAS/NS/12/AJIT."
      />
      <StickerEditor initial={settings} canEdit={canEdit} companyCode={company.tenantCode} />
    </div>
  );
}
