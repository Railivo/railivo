import 'server-only';
import type { BranchDto, ModeSettingDto, StationDto } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';

/** Branches, modes and stations the requirement form chooses from. */
export async function loadRequirementFormData() {
  const [branches, modes, stations] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<ModeSettingDto[]>('/settings/modes'),
    adminFetch<StationDto[]>('/stations'),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    modes: modes.filter((m) => m.enabled),
    stations: stations.filter((s) => s.isActive),
  };
}
