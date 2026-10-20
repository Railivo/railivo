import type { Metadata } from 'next';
import { NoPermission, PageHeader } from '@/components/ui';
import { canImportRates } from '../rate-editor';
import { ImportForm } from './import-form';

export const metadata: Metadata = { title: 'Import rate chart' };

export default async function ImportRatesPage() {
  return (
    <>
      <PageHeader
        title="Import rate chart"
        description="Preview first: nothing changes until you click Import. Every change is recorded in the audit log."
        back={{ href: '/admin/rates', label: 'Rates' }}
      />
      {(await canImportRates()) ? (
        <ImportForm />
      ) : (
        <NoPermission>Only admins can import or change rates.</NoPermission>
      )}
    </>
  );
}
