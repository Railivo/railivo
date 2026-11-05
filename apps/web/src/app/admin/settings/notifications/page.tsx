import type { NotificationSettingsDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { NotificationsForm } from './notifications-form';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const [settings, canEdit] = await Promise.all([
    adminFetch<NotificationSettingsDto>('/settings/notifications'),
    canEditSettings(),
  ]);
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Notifications"
        description="Consignors and consignees hear about their parcel at each step: booked, loaded, arrived, ready or out for delivery, and delivered. Every message and what happened to it shows on the bilty."
      />
      {settings.provider.connected ? (
        <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900">
          Messages go out through: {settings.provider.name}.
        </p>
      ) : (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          No WhatsApp or SMS provider is connected yet. While switched on, messages are recorded on
          each bilty as “Not sent”, so you can see what customers will receive. Connecting needs
          Meta business verification, DLT registration and a provider account.
        </p>
      )}
      <NotificationsForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
