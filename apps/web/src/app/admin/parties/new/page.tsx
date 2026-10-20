import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { PartyForm } from '../party-form';

export const metadata: Metadata = { title: 'Add party' };

export default function NewPartyPage() {
  return (
    <>
      <PageHeader title="Add customer" back={{ href: '/admin/parties', label: 'Customers' }} />
      <PartyForm />
    </>
  );
}
