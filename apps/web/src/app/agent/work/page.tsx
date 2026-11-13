import type { AgentWorkDto, CompanyProfileDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { RespondToWork } from '@/app/leaseholder/respond';
import { RequirementSheet } from '@/app/s/[token]/requirement-sheet';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Work' };

/** Pickups and bookings the office gave to this agent (decision 0044). */
export default async function AgentWork() {
  const { company, work } = await adminFetch<AgentWorkDto>('/agent/work');
  // The sheets show the operator's name and number at the top, as on the links.
  const shown = {
    legalName: company.name,
    brandName: company.name,
    phone: company.phone,
  } as CompanyProfileDto;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Work for you"
        description="Pickups and bookings the office gave you. Accept, or give it back with a reason."
      />
      {work.length ? (
        work.map((w) => (
          <div key={w.id} className="space-y-3">
            <div className="overflow-x-auto rounded-2xl shadow-soft">
              <RequirementSheet s={w} company={shown} />
            </div>
            <RespondToWork id={w.id} accepted={w.accepted} area="agent" />
          </div>
        ))
      ) : (
        <EmptyState title="Nothing waiting">
          When the office gives you work, it shows here.
        </EmptyState>
      )}
    </div>
  );
}
