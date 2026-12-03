import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/session';

/** Only the platform's super admins (decision 0072); the API checks again. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdminUser();
  if (!user.platform) redirect('/admin/denied?area=platform');
  return children;
}
