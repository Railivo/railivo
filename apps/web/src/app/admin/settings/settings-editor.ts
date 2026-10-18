import 'server-only';
import { hasAnyRole, SETTINGS_EDITOR_ROLES } from '@railivo/shared';
import { requireAdminUser } from '@/lib/session';

/** Only admins can change settings; operations staff can view them. */
export async function canEditSettings(): Promise<boolean> {
  const { user } = await requireAdminUser();
  return hasAnyRole(user.roles, SETTINGS_EDITOR_ROLES);
}
