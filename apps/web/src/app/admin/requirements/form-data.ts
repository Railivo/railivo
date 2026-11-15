import 'server-only';
import type { BranchDto, ModeSettingDto, PartyDto, StationDto } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';

/** Branches, modes, stations and customers the requirement form chooses from. */
export async function loadRequirementFormData() {
  const [branches, modes, stations, parties] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<ModeSettingDto[]>('/settings/modes'),
    adminFetch<StationDto[]>('/stations'),
    // Staff who can't see customers still take requirements down by hand.
    adminFetch<PartyDto[]>('/parties').catch(() => [] as PartyDto[]),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    modes: modes.filter((m) => m.enabled),
    stations: stations.filter((s) => s.isActive),
    parties,
  };
}
