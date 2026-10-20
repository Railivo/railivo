import 'server-only';
import type { AgentDto, BranchDto, StationDto } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';

/** Branches, stations and agents the hub form chooses from. */
export async function loadHubFormData() {
  const [branches, stations, agents] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<StationDto[]>('/stations'),
    adminFetch<AgentDto[]>('/agents'),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    stations: stations.filter((s) => s.isActive),
    agents: agents.filter((a) => a.isActive),
  };
}
