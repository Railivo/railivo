import 'server-only';
import { hasAnyRole, RATE_EDITOR_ROLES } from '@railivo/shared';
import { requireAdminUser } from '@/lib/session';

/** Rates are commercially sensitive: only admins may change them (operations can view). */
export async function canEditRates(): Promise<boolean> {
  const { user } = await requireAdminUser();
  return hasAnyRole(user.roles, RATE_EDITOR_ROLES);
}
