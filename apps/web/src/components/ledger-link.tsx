import { can } from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { LinkButton } from './ui';

/**
 * Opens the accounts ledger of a customer, agent or leaseholder: every bilty billed to them,
 * payment and note, with the running balance. Only for people who see the accounts book.
 */
export async function LedgerLink({
  partyId,
  agentId,
  leaseholderId,
}: {
  partyId?: string;
  agentId?: string;
  leaseholderId?: string;
}) {
  const { user } = await requireAdminUser();
  if (!can(user.permissions, 'accounts', 'VIEW')) return null;
  const query = new URLSearchParams(
    partyId ? { partyId } : agentId ? { agentId } : { leaseholderId: leaseholderId ?? '' },
  );
  const ledger = await adminFetch<{ id: string }>(`/accounts/ledgers/for?${query}`).catch(
    () => null,
  );
  if (!ledger) return null;
  return (
    <LinkButton
      href={`/admin/accounts/ledgers/${ledger.id}`}
      variant="secondary"
      hint="Their account: every bilty billed to them (freight and GST), payments, notes and the balance, like a party ledger in OnlineLR or Tally."
    >
      Ledger
    </LinkButton>
  );
}
