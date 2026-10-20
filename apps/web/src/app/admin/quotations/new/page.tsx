import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { requirePermission } from '@/lib/session';
import { loadQuotationFormData } from '../form-data';
import { QuotationForm } from '../quotation-form';

export const metadata: Metadata = { title: 'New quotation' };

export default async function NewQuotationPage() {
  await requirePermission(['bilties', 'EDIT']);
  const data = await loadQuotationFormData();
  return (
    <>
      <PageHeader
        title="New quotation"
        description="Rates for a customer on one or more routes, valid until a date. Once accepted, bilties made from it use these rates."
        back={{ href: '/admin/quotations', label: 'Quotations' }}
      />
      <QuotationForm {...data} />
    </>
  );
}
