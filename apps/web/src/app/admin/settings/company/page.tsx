import type { BranchDto, CompanyProfileDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { BrandingCard } from './branding-card';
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
        description="Your logo and letterhead, company details, bank and payment, bilty numbering and print settings."
      />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <BrandingCard kind="logo" url={profile.logoUrl} canEdit={canEdit} />
        <BrandingCard kind="letterhead" url={profile.letterheadUrl} canEdit={canEdit} />
      </div>
      <CompanyForm profile={profile} sampleBranch={branches[0]?.code ?? 'RJT'} canEdit={canEdit} />
    </>
  );
}
