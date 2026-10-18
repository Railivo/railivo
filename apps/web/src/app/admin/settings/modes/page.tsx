import type { ModeSettingDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { ModeForm } from './mode-form';

export const metadata: Metadata = { title: 'Transport modes' };

export default async function ModesPage() {
  const [modes, canEdit] = await Promise.all([
    adminFetch<ModeSettingDto[]>('/settings/modes'),
    canEditSettings(),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Transport modes"
        description="Which modes you book, their code in bilty numbers, and their GST rate. Have your CA confirm GST rates. New rates apply to new bilties only."
      />
      <div className="space-y-4">
        {modes.map((setting) => (
          <ModeForm key={setting.mode} setting={setting} canEdit={canEdit} />
        ))}
      </div>
    </div>
  );
}
