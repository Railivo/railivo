import { requirePermission } from '@/lib/session';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePermission(
    ['reports', 'VIEW'],
    ['deliveries', 'VIEW'],
    ['loads', 'VIEW'],
    ['audit', 'FULL'],
  );
  return children;
}
