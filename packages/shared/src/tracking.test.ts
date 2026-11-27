import { describe, expect, it } from 'vitest';
import { trackingJourney } from './tracking';

const at = (h: number) => `2026-11-26T${String(h).padStart(2, '0')}:00:00.000Z`;

describe('trackingJourney', () => {
  it('marks the steps reached, the current one, and those still to come', () => {
    const j = trackingJourney({
      status: 'IN_TRANSIT',
      timeline: [
        { status: 'LR_GENERATED', at: at(9) },
        { status: 'MANIFESTED', at: at(10) },
        { status: 'HANDED_TO_RAIL', at: at(12) },
        { status: 'IN_TRANSIT', at: at(14) },
      ],
    });
    expect(j.attention).toBeNull();
    expect(j.steps.map((s) => [s.key, s.state, s.at])).toEqual([
      ['BOOKED', 'done', at(9)],
      ['IN_TRANSIT', 'current', at(12)],
      ['AT_DESTINATION', 'next', null],
      ['DELIVERED', 'next', null],
    ]);
  });

  it('names the destination step by how it is delivered, and finishes when delivered', () => {
    const ready = trackingJourney({
      status: 'READY_FOR_COLLECTION',
      timeline: [{ status: 'READY_FOR_COLLECTION', at: at(9) }],
    });
    expect(ready.steps[2]).toMatchObject({ label: 'Ready for collection', state: 'current' });
    const done = trackingJourney({ status: 'DELIVERED', timeline: [] });
    expect(done.steps.every((s) => s.state === 'done')).toBe(true);
  });

  it('shows how far a held or lost bilty got, and what is wrong', () => {
    const j = trackingJourney({
      status: 'ON_HOLD',
      timeline: [
        { status: 'LR_GENERATED', at: at(9) },
        { status: 'HANDED_TO_RAIL', at: at(12) },
        { status: 'ON_HOLD', at: at(15) },
      ],
    });
    expect(j.steps.map((s) => s.state)).toEqual(['done', 'current', 'next', 'next']);
    expect(j.attention).toMatchObject({ status: 'ON_HOLD', label: 'On hold' });
    expect(trackingJourney({ status: 'LOST', timeline: [] }).attention?.message).toMatch(
      /complaint/,
    );
  });
});
