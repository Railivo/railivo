/**
 * The single list of shipment statuses and allowed moves (docs/PLAN.md section 6).
 * The API refuses any status change not listed here.
 */
export const SHIPMENT_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'PICKUP_ASSIGNED',
  'PICKED_UP',
  'AWAITING_DROP',
  'RECEIVED_AT_ORIGIN',
  'LR_GENERATED',
  'MANIFESTED',
  'HANDED_TO_RAIL',
  'IN_TRANSIT',
  'ARRIVED_AT_DESTINATION',
  'RECEIVED_AT_DESTINATION',
  'OUT_FOR_DELIVERY',
  'READY_FOR_COLLECTION',
  'DELIVERED',
  'ON_HOLD',
  'CANCELLED',
  'RETURN_TO_ORIGIN',
  'RETURNED',
  'DAMAGED',
  'LOST',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  DRAFT: 'Draft',
  CONFIRMED: 'Confirmed',
  PICKUP_ASSIGNED: 'Pickup assigned',
  PICKED_UP: 'Picked up',
  AWAITING_DROP: 'Awaiting drop',
  RECEIVED_AT_ORIGIN: 'Received at origin',
  LR_GENERATED: 'Bilty generated',
  MANIFESTED: 'Added to load',
  HANDED_TO_RAIL: 'Handed to rail',
  IN_TRANSIT: 'In transit',
  ARRIVED_AT_DESTINATION: 'Arrived at destination',
  RECEIVED_AT_DESTINATION: 'Received at destination',
  OUT_FOR_DELIVERY: 'Out for delivery',
  READY_FOR_COLLECTION: 'Ready for collection',
  DELIVERED: 'Delivered',
  ON_HOLD: 'On hold',
  CANCELLED: 'Cancelled',
  RETURN_TO_ORIGIN: 'Returning to origin',
  RETURNED: 'Returned',
  DAMAGED: 'Damaged',
  LOST: 'Lost',
};

const LOSS: ShipmentStatus[] = ['DAMAGED', 'LOST'];

const TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  DRAFT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PICKUP_ASSIGNED', 'AWAITING_DROP', 'ON_HOLD', 'CANCELLED'],
  PICKUP_ASSIGNED: ['PICKED_UP', 'CONFIRMED', 'ON_HOLD', 'CANCELLED'],
  PICKED_UP: ['RECEIVED_AT_ORIGIN', 'ON_HOLD', ...LOSS],
  AWAITING_DROP: ['RECEIVED_AT_ORIGIN', 'CANCELLED'],
  RECEIVED_AT_ORIGIN: ['LR_GENERATED', 'ON_HOLD', 'RETURN_TO_ORIGIN', ...LOSS],
  LR_GENERATED: ['MANIFESTED', 'ON_HOLD', 'CANCELLED', 'RETURN_TO_ORIGIN', ...LOSS],
  // Taken off a load (e.g. missed train) goes back to LR_GENERATED to be loaded again.
  MANIFESTED: ['HANDED_TO_RAIL', 'LR_GENERATED', 'ON_HOLD', ...LOSS],
  HANDED_TO_RAIL: ['IN_TRANSIT', 'LR_GENERATED', ...LOSS],
  IN_TRANSIT: ['ARRIVED_AT_DESTINATION', ...LOSS],
  ARRIVED_AT_DESTINATION: ['RECEIVED_AT_DESTINATION', ...LOSS],
  RECEIVED_AT_DESTINATION: [
    'OUT_FOR_DELIVERY',
    'READY_FOR_COLLECTION',
    'ON_HOLD',
    'RETURN_TO_ORIGIN',
    ...LOSS,
  ],
  // A failed delivery attempt comes back to the destination agent.
  OUT_FOR_DELIVERY: ['DELIVERED', 'RECEIVED_AT_DESTINATION', ...LOSS],
  READY_FOR_COLLECTION: ['DELIVERED', 'OUT_FOR_DELIVERY', 'RETURN_TO_ORIGIN'],
  DELIVERED: [],
  // Resuming from hold returns to the status it was held from; checked with `heldFrom`.
  ON_HOLD: [],
  CANCELLED: [],
  RETURN_TO_ORIGIN: ['RETURNED', ...LOSS],
  RETURNED: [],
  DAMAGED: ['RETURN_TO_ORIGIN', 'DELIVERED'],
  LOST: [],
};

/**
 * Whether a shipment may move from one status to another. From ON_HOLD it may return to the
 * status it was held from, or be cancelled or returned.
 */
export function canTransition(
  from: ShipmentStatus,
  to: ShipmentStatus,
  heldFrom?: ShipmentStatus,
): boolean {
  if (from === 'ON_HOLD') {
    return (
      (heldFrom !== undefined && to === heldFrom) || to === 'CANCELLED' || to === 'RETURN_TO_ORIGIN'
    );
  }
  return TRANSITIONS[from].includes(to);
}

/** Statuses after which a bilty's details (parties, goods, charges) can no longer be edited. */
export const BILTY_EDITABLE_STATUSES: readonly ShipmentStatus[] = [
  'DRAFT',
  'CONFIRMED',
  'RECEIVED_AT_ORIGIN',
  'LR_GENERATED',
  // Held (e.g. waiting for a price approval) can be put right before it goes on.
  'ON_HOLD',
];
