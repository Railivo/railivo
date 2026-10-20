import 'server-only';
import { userCan } from '@/lib/session';

/** Changing company settings, branches, modes and charges needs settings:EDIT (docs/PLAN.md 9b). */
export async function canEditSettings(): Promise<boolean> {
  return userCan('settings', 'EDIT');
}
