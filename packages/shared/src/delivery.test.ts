import { describe, expect, it } from 'vitest';
import {
  agentDuePaise,
  allocateRemittance,
  collectionInputSchema,
  deliveryProblems,
  outstandingPaise,
} from './delivery';

const base = {
  status: 'READY_FOR_COLLECTION' as const,
  paymentType: 'TO_PAY' as const,
  balancePaise: 100_000,
  collectedPaise: 0,
  podRequired: false,
  canOverride: false,
};
const fields = (problems: { field: string }[]) => problems.map((p) => p.field);

describe('deliveryProblems', () => {
  it('lets a To Pay bilty go once the full balance is collected', () => {
    expect(
      deliveryProblems({
        ...base,
        input: { allowBalanceDue: false, collection: { amountPaise: 100_000 } },
      }),
    ).toEqual([]);
    expect(
      deliveryProblems({ ...base, collectedPaise: 100_000, input: { allowBalanceDue: false } }),
    ).toEqual([]);
  });

  it('refuses delivery with To Pay due unless the office overrides with a note', () => {
    const part = { amountPaise: 40_000 };
    expect(
      fields(deliveryProblems({ ...base, input: { allowBalanceDue: false, collection: part } })),
    ).toEqual(['collection.amountPaise']);
    expect(
      fields(deliveryProblems({ ...base, input: { allowBalanceDue: true, collection: part } })),
    ).toEqual(['allowBalanceDue']);
    expect(
      fields(deliveryProblems({ ...base, canOverride: true, input: { allowBalanceDue: true } })),
    ).toEqual(['note']);
    expect(
      deliveryProblems({
        ...base,
        canOverride: true,
        input: { allowBalanceDue: true, note: 'Monthly party, agreed' },
      }),
    ).toEqual([]);
  });

  it('does not ask for money on Paid and TBB bilties', () => {
    expect(
      deliveryProblems({ ...base, paymentType: 'TBB', input: { allowBalanceDue: false } }),
    ).toEqual([]);
  });

  it('refuses taking more than is due', () => {
    expect(
      fields(
        deliveryProblems({
          ...base,
          input: { allowBalanceDue: false, collection: { amountPaise: 100_001 } },
        }),
      ),
    ).toContain('collection.amountPaise');
  });

  it('asks for the receiver and a POD photo at stations that need proof of delivery', () => {
    const p = deliveryProblems({
      ...base,
      podRequired: true,
      collectedPaise: 100_000,
      input: { allowBalanceDue: false },
    });
    expect(fields(p)).toEqual(['receiverName', 'receiverMobile', 'podPhoto']);
    const withPhoto = deliveryProblems({
      ...base,
      podRequired: true,
      podPhotos: 1,
      collectedPaise: 100_000,
      input: { allowBalanceDue: false, receiverName: 'R', receiverMobile: '9800000000' },
    });
    expect(withPhoto).toEqual([]);
  });

  it('only delivers bilties received at the destination', () => {
    expect(
      fields(
        deliveryProblems({
          ...base,
          status: 'IN_TRANSIT',
          collectedPaise: 100_000,
          input: { allowBalanceDue: false },
        }),
      ),
    ).toEqual(['_']);
  });
});

describe('money', () => {
  it('works out what is still due and what an agent owes', () => {
    expect(outstandingPaise({ balancePaise: 5000, collectedPaise: 2000 })).toBe(3000);
    expect(outstandingPaise({ balancePaise: 5000, collectedPaise: 6000 })).toBe(0);
    expect(
      agentDuePaise({ collectedBy: 'AGENT', amountPaise: 10_000, serviceChargePaise: 1_500 }),
    ).toBe(8_500);
    expect(
      agentDuePaise({ collectedBy: 'OFFICE', amountPaise: 10_000, serviceChargePaise: 0 }),
    ).toBe(0);
  });

  it('keeps service charges to agents and below the amount', () => {
    const c = { amountPaise: 1000, mode: 'CASH', receivedOn: '2026-10-20' };
    expect(
      collectionInputSchema.safeParse({ ...c, collectedBy: 'OFFICE', serviceChargePaise: 10 })
        .success,
    ).toBe(false);
    expect(
      collectionInputSchema.safeParse({ ...c, collectedBy: 'AGENT', serviceChargePaise: 1001 })
        .success,
    ).toBe(false);
    expect(
      collectionInputSchema.parse({ ...c, collectedBy: 'AGENT', serviceChargePaise: 200 })
        .serviceChargePaise,
    ).toBe(200);
  });
});

describe('allocateRemittance', () => {
  const cs = [
    { id: 'b', receivedOn: '2026-10-12', remainingPaise: 5000 },
    { id: 'a', receivedOn: '2026-10-10', remainingPaise: 3000 },
    { id: 'c', receivedOn: '2026-10-15', remainingPaise: 2000 },
  ];

  it('settles everything when the full amount comes in', () => {
    expect(allocateRemittance(10000, cs)).toEqual({
      duePaise: 10000,
      allocations: [
        { collectionId: 'a', amountPaise: 3000 },
        { collectionId: 'b', amountPaise: 5000 },
        { collectionId: 'c', amountPaise: 2000 },
      ],
    });
  });

  it('settles the oldest first on a part payment', () => {
    expect(allocateRemittance(4000, cs).allocations).toEqual([
      { collectionId: 'a', amountPaise: 3000 },
      { collectionId: 'b', amountPaise: 1000 },
    ]);
  });
});

describe('delivery code', () => {
  const base = {
    status: 'READY_FOR_COLLECTION' as const,
    paymentType: 'PAID' as const,
    balancePaise: 0,
    collectedPaise: 0,
    podRequired: false,
    canOverride: false,
    otpRequired: true,
  };
  it('needs the code, and only the office may deliver without it, saying why', () => {
    const fields = (input: Record<string, unknown>, canSkipOtp = false) =>
      deliveryProblems({ ...base, canSkipOtp, input: { allowBalanceDue: false, ...input } }).map(
        (p) => p.field,
      );
    expect(fields({})).toEqual(['otp']);
    expect(fields({ otp: '1234' })).toEqual([]);
    expect(fields({ withoutOtp: true, note: 'Customer lost the phone' })).toEqual(['otp']);
    expect(fields({ withoutOtp: true }, true)).toEqual(['note']);
    expect(fields({ withoutOtp: true, note: 'Customer lost the phone' }, true)).toEqual([]);
    expect(
      deliveryProblems({ ...base, otpRequired: false, input: { allowBalanceDue: false } }),
    ).toEqual([]);
  });
});
