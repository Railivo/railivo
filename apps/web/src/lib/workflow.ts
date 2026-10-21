import 'server-only';
import type { ShipmentStatus, WorkflowChecklistDto } from '@railivo/shared';
import { adminFetch } from './admin';
import { ApiError } from './api';

/** The company's checklists to tick before a status step (Settings → Workflow). */
export function checklistsFor(
  status: ShipmentStatus,
  source: 'OFFICE' | 'AGENT' = 'OFFICE',
): Promise<WorkflowChecklistDto[]> {
  return adminFetch<WorkflowChecklistDto[]>(
    `/workflow-checklists?status=${status}&source=${source}`,
  ).catch((error) => {
    // A missing permission just means no checklists; anything else (e.g. a login redirect) goes on.
    if (error instanceof ApiError) return [];
    throw error;
  });
}

/** Checklists for several steps at once, keyed by status. */
export async function checklistsByStatus(
  statuses: ShipmentStatus[],
  source: 'OFFICE' | 'AGENT' = 'OFFICE',
): Promise<Partial<Record<ShipmentStatus, WorkflowChecklistDto[]>>> {
  const lists = await Promise.all(statuses.map((s) => checklistsFor(s, source)));
  return Object.fromEntries(statuses.map((s, i) => [s, lists[i]]));
}

/** The steps made from the delivery screens. */
export const DELIVERY_STEP_STATUSES: ShipmentStatus[] = [
  'READY_FOR_COLLECTION',
  'OUT_FOR_DELIVERY',
  'RECEIVED_AT_DESTINATION',
  'DELIVERED',
];
