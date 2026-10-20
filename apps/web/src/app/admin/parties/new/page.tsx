import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { customFieldsFor } from '@/lib/custom-fields';
import { PartyForm } from '../party-form';

export const metadata: Metadata = { title: 'Add party' };

export default async function NewPartyPage() {
  const fields = await customFieldsFor('PARTY');
  return (
    <>
      <PageHeader title="Add customer" back={{ href: '/admin/parties', label: 'Customers' }} />
      <PartyForm fields={fields} />
    </>
  );
}
