import 'server-only';
import type { BranchDto, TaskAssignees } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';

export async function loadRuleFormData() {
  const [branches, assignees] = await Promise.all([
    adminFetch<BranchDto[]>('/branches').catch(() => [] as BranchDto[]),
    adminFetch<TaskAssignees>('/office-tasks/assignees'),
  ]);
  return { branches: branches.filter((b) => b.isActive), assignees };
}
