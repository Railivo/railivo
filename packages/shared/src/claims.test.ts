import { describe, expect, it } from 'vitest';
import { type ClaimDto, canMoveClaim, claimInputSchema, toPortalClaim } from './claims';

describe('claims', () => {
  it('closes only from open or being looked into, and never reopens', () => {
    expect(canMoveClaim('OPEN', 'INVESTIGATING')).toBe(true);
    expect(canMoveClaim('OPEN', 'SETTLED')).toBe(true);
    expect(canMoveClaim('INVESTIGATING', 'REJECTED')).toBe(true);
    expect(canMoveClaim('INVESTIGATING', 'OPEN')).toBe(false);
    expect(canMoveClaim('SETTLED', 'REJECTED')).toBe(false);
    expect(canMoveClaim('REJECTED', 'OPEN')).toBe(false);
  });

  it('needs a kind and a real description; the amount is optional', () => {
    const base = {
      biltyId: '00000000-0000-4000-8000-000000000000',
      kind: 'DAMAGE',
      description: 'Two cartons arrived crushed.',
    };
    expect(claimInputSchema.parse({ ...base, claimedPaise: '' }).claimedPaise).toBeUndefined();
    expect(claimInputSchema.safeParse({ ...base, kind: 'THEFT' }).success).toBe(false);
    expect(claimInputSchema.safeParse({ ...base, description: 'bad' }).success).toBe(false);
    expect(claimInputSchema.safeParse({ ...base, claimedPaise: -1 }).success).toBe(false);
  });

  it('keeps office notes and staff names out of what the customer sees', () => {
    const c: ClaimDto = {
      id: 'c1',
      number: 'NL/CLM/26-27/0001',
      bilty: { id: 'b1', number: 'NL/RJT/26-27/0001' },
      party: { id: 'p1', name: 'Patel Traders' },
      kind: 'LOSS',
      status: 'INVESTIGATING',
      description: 'Nothing arrived.',
      claimedPaise: 100,
      settledPaise: null,
      resolution: null,
      investigationNote: 'Agent says it never left Rajkot',
      raisedBy: 'CUSTOMER',
      raisedByName: 'Asha',
      createdAt: '2026-11-15T00:00:00.000Z',
      resolvedAt: null,
      creditNote: null,
    };
    const seen = toPortalClaim(c);
    expect(seen).not.toHaveProperty('investigationNote');
    expect(seen).not.toHaveProperty('raisedByName');
    expect(seen).not.toHaveProperty('party');
    expect(seen.status).toBe('INVESTIGATING');
  });
});
