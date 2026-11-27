import { type PortalStage, portalStage } from './portal';
import { SHIPMENT_STATUS_LABELS, type ShipmentStatus } from './statuses';

/**
 * The journey a customer sees when tracking (decision 0062): four steps from booked to
 * delivered, done ones with their time, the rest still to come. A bilty that is held, returning,
 * damaged or lost shows where it got to and what is wrong.
 */

export const JOURNEY_STEPS = ['BOOKED', 'IN_TRANSIT', 'AT_DESTINATION', 'DELIVERED'] as const;
export type JourneyStepKey = (typeof JOURNEY_STEPS)[number];

export interface JourneyStep {
  key: JourneyStepKey;
  label: string;
  /** When the bilty first reached this step; null if it hasn't yet. */
  at: string | null;
  state: 'done' | 'current' | 'next';
}

export interface Journey {
  steps: JourneyStep[];
  /** Set when something is wrong: the status and what it means for the customer. */
  attention: { status: ShipmentStatus; label: string; message: string } | null;
}

const ATTENTION_MESSAGES: Partial<Record<ShipmentStatus, string>> = {
  ON_HOLD: 'Your parcel is on hold. The office will call you, or you can call them.',
  RETURN_TO_ORIGIN: 'Your parcel is being sent back to where it was booked.',
  RETURNED: 'Your parcel has been returned to where it was booked.',
  DAMAGED: 'Your parcel was found damaged. You can raise a complaint below.',
  LOST: 'Your parcel has been reported lost. You can raise a complaint below.',
};

export function trackingJourney(input: {
  status: ShipmentStatus;
  timeline: { status: ShipmentStatus; at: string }[];
  /** Door delivery says "Out for delivery" at the destination; station delivery "Ready for collection". */
  deliveryType?: 'DOOR' | 'STATION' | null;
}): Journey {
  const reached = new Map<JourneyStepKey, string>();
  let furthest = -1;
  for (const t of input.timeline) {
    const stage = portalStage(t.status);
    const i = JOURNEY_STEPS.indexOf(stage as JourneyStepKey);
    if (i < 0) continue;
    if (!reached.has(stage as JourneyStepKey)) reached.set(stage as JourneyStepKey, t.at);
    furthest = Math.max(furthest, i);
  }
  const now: PortalStage | null = portalStage(input.status);
  const nowIndex = JOURNEY_STEPS.indexOf(now as JourneyStepKey);
  const at = nowIndex >= 0 ? nowIndex : Math.max(furthest, 0);
  const delivered = now === 'DELIVERED';
  const labels: Record<JourneyStepKey, string> = {
    BOOKED: 'Booked',
    IN_TRANSIT: 'On the train',
    AT_DESTINATION:
      input.status === 'OUT_FOR_DELIVERY'
        ? 'Out for delivery'
        : input.status === 'READY_FOR_COLLECTION'
          ? 'Ready for collection'
          : 'At destination',
    DELIVERED: 'Delivered',
  };
  const steps = JOURNEY_STEPS.map((key, i) => ({
    key,
    label: labels[key],
    at: reached.get(key) ?? null,
    state: (i < at || delivered ? 'done' : i === at ? 'current' : 'next') as JourneyStep['state'],
  }));
  // Booked is always done once there is a bilty.
  if (steps[0] && steps[0].state === 'current' && at > 0) steps[0].state = 'done';
  const message = ATTENTION_MESSAGES[input.status];
  return {
    steps,
    attention:
      now === 'ATTENTION'
        ? {
            status: input.status,
            label: SHIPMENT_STATUS_LABELS[input.status],
            message: message ?? 'Please call the office about your parcel.',
          }
        : null,
  };
}
