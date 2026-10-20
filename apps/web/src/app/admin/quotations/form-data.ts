import 'server-only';
import type { BranchDto, ModeSettingDto, PartyDto, StationDto } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';

/** Branches, modes, stations and customers the quotation form chooses from. */
export async function loadQuotationFormData() {
  const [branches, modes, stations, parties] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<ModeSettingDto[]>('/settings/modes'),
    adminFetch<StationDto[]>('/stations'),
    adminFetch<PartyDto[]>('/parties'),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    modes,
    stations: stations.filter((s) => s.isActive),
    parties,
  };
}
