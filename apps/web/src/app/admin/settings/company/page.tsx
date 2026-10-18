import type { BranchDto, CompanyProfileDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { CompanyForm } from './company-form';

export const metadata: Metadata = { title: 'Company settings' };

export default async function CompanySettingsPage() {
  const [profile, branches, canEdit] = await Promise.all([
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
    canEditSettings(),
  ]);

  return (
    <>
      <PageHeader
        title="Company"
        description="Your company details, bank and payment, bilty numbering and print settings."
      />
      <CompanyForm profile={profile} sampleBranch={branches[0]?.code ?? 'RJT'} canEdit={canEdit} />
    </>
  );
}
