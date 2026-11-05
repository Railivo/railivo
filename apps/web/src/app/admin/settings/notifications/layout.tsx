import { requirePermission } from '@/lib/session';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePermission(['settings', 'VIEW']);
  return children;
}
