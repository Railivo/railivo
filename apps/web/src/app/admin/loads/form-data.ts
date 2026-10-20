import 'server-only';
import type { AgentDto, BranchDto, LeaseholderDto, StationDto } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import type { LoadFormProps } from './load-form';

/** Masters the load form chooses from. */
export async function loadLoadFormData(): Promise<Omit<LoadFormProps, 'load'>> {
  const [branches, stations, agents, leaseholders] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<StationDto[]>('/stations'),
    adminFetch<AgentDto[]>('/agents'),
    adminFetch<LeaseholderDto[]>('/leaseholders'),
  ]);
  return {
    branches: branches.filter((b) => b.isActive),
    stations: stations.filter((s) => s.isActive),
    agents: agents.filter((a) => a.isActive),
    leaseholders: leaseholders.filter((l) => l.isActive),
  };
}
