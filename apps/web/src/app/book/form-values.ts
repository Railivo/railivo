import 'server-only';
import { readKg, readRupees } from '@/lib/amounts';
import { checkbox, text } from '@/lib/forms';

/**
 * The booking form's shipment fields as the shared schemas expect them, for the website and the
 * customer portal alike, plus any weight or money that couldn't be read.
 */
export function shipmentRequestFromForm(form: FormData) {
  const kg = readKg(text(form, 'weightKg'));
  const value = readRupees(text(form, 'declaredValue'));
  return {
    values: {
      originStationId: text(form, 'originStationId'),
      destinationStationId: text(form, 'destinationStationId'),
      packages: text(form, 'packages'),
      weightGrams: kg.grams ?? '',
      goods: text(form, 'goods'),
      declaredValuePaise: value.paise ?? '',
      pickup: text(form, 'handover') === 'pickup',
      pickupAddress: text(form, 'pickupAddress'),
      pickupPincode: text(form, 'pickupPincode'),
      wantedBy: text(form, 'wantedBy'),
      receiverName: text(form, 'receiverName'),
      receiverMobile: text(form, 'receiverMobile'),
      notes: text(form, 'notes'),
      acceptTerms: checkbox(form, 'acceptTerms'),
    },
    unreadable: {
      ...(kg.error ? { weightGrams: kg.error } : {}),
      ...(value.error ? { declaredValuePaise: value.error } : {}),
    },
  };
}
