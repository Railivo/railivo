/**
 * Indian GST rules used on bilties (docs/PLAN.md section 9). A CA confirms rates and rules
 * before launch; rates per mode are tenant settings, this file holds the statutory parts.
 */

export interface IndianState {
  /** GST state code, the first two digits of a GSTIN. */
  code: string;
  name: string;
  /** Union territory without a legislature: CGST + UTGST instead of CGST + SGST. */
  utgst: boolean;
}

export const INDIAN_STATES: readonly IndianState[] = [
  { code: '01', name: 'Jammu and Kashmir', utgst: false },
  { code: '02', name: 'Himachal Pradesh', utgst: false },
  { code: '03', name: 'Punjab', utgst: false },
  { code: '04', name: 'Chandigarh', utgst: true },
  { code: '05', name: 'Uttarakhand', utgst: false },
  { code: '06', name: 'Haryana', utgst: false },
  { code: '07', name: 'Delhi', utgst: false },
  { code: '08', name: 'Rajasthan', utgst: false },
  { code: '09', name: 'Uttar Pradesh', utgst: false },
  { code: '10', name: 'Bihar', utgst: false },
  { code: '11', name: 'Sikkim', utgst: false },
  { code: '12', name: 'Arunachal Pradesh', utgst: false },
  { code: '13', name: 'Nagaland', utgst: false },
  { code: '14', name: 'Manipur', utgst: false },
  { code: '15', name: 'Mizoram', utgst: false },
  { code: '16', name: 'Tripura', utgst: false },
  { code: '17', name: 'Meghalaya', utgst: false },
  { code: '18', name: 'Assam', utgst: false },
  { code: '19', name: 'West Bengal', utgst: false },
  { code: '20', name: 'Jharkhand', utgst: false },
  { code: '21', name: 'Odisha', utgst: false },
  { code: '22', name: 'Chhattisgarh', utgst: false },
  { code: '23', name: 'Madhya Pradesh', utgst: false },
  { code: '24', name: 'Gujarat', utgst: false },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', utgst: true },
  { code: '27', name: 'Maharashtra', utgst: false },
  { code: '29', name: 'Karnataka', utgst: false },
  { code: '30', name: 'Goa', utgst: false },
  { code: '31', name: 'Lakshadweep', utgst: true },
  { code: '32', name: 'Kerala', utgst: false },
  { code: '33', name: 'Tamil Nadu', utgst: false },
  { code: '34', name: 'Puducherry', utgst: false },
  { code: '35', name: 'Andaman and Nicobar Islands', utgst: true },
  { code: '36', name: 'Telangana', utgst: false },
  { code: '37', name: 'Andhra Pradesh', utgst: false },
  { code: '38', name: 'Ladakh', utgst: true },
  { code: '97', name: 'Other Territory', utgst: true },
];

const STATES_BY_CODE = new Map(INDIAN_STATES.map((s) => [s.code, s]));

export function stateByCode(code: string | null | undefined): IndianState | undefined {
  return code ? STATES_BY_CODE.get(code) : undefined;
}

const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The 15th character of a GSTIN is a check digit over the first 14 (mod-36 Luhn variant). */
function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GSTIN_CHARS.indexOf(first14[i] as string);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] as string;
}

/** Why a GSTIN is invalid, or null if it is valid. Expects uppercase, no spaces. */
export function gstinProblem(gstin: string): string | null {
  if (gstin.length !== 15) return 'GSTIN must be 15 characters';
  if (!GSTIN_PATTERN.test(gstin)) return 'GSTIN format is not valid';
  if (!stateByCode(gstin.slice(0, 2)))
    return `GSTIN starts with unknown state code ${gstin.slice(0, 2)}`;
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return 'GSTIN check digit does not match; please check for a typo';
  }
  return null;
}

/** PAN is characters 3–12 of a GSTIN. */
export function panFromGstin(gstin: string): string {
  return gstin.slice(2, 12);
}

export const TAX_TYPES = ['CGST_SGST', 'CGST_UTGST', 'IGST', 'NONE'] as const;
export type TaxType = (typeof TAX_TYPES)[number];

export interface GstInput {
  /** Freight + extra charges, in paise. */
  taxablePaise: number;
  /** GST rate in basis points: 500 = 5%. */
  gstRateBps: number;
  /** State of the branch issuing the bilty (its GSTIN state). */
  supplierStateCode: string;
  /** GSTIN of the billed party, if registered. */
  billedPartyGstin?: string | null;
  /** Where the goods were handed over for transport (used when the billed party has no GSTIN). */
  originStateCode: string;
}

export interface GstResult {
  taxType: TaxType;
  /** State code used as the place of supply. */
  placeOfSupply: string;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

/**
 * Place of supply for transport of goods (IGST Act s.12(8)): the recipient's state when the
 * billed party is GST-registered, otherwise where the goods were handed over for transport.
 * Same state as the supplier → CGST + SGST (or CGST + UTGST); different state → IGST.
 * Each half is rounded to the nearest paisa.
 */
export function calculateGst(input: GstInput): GstResult {
  const { taxablePaise, gstRateBps, supplierStateCode } = input;
  if (!Number.isSafeInteger(taxablePaise) || taxablePaise < 0) {
    throw new Error('Taxable amount must be a whole, non-negative number of paise');
  }
  if (!Number.isInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 10_000) {
    throw new Error('GST rate must be between 0 and 10000 basis points');
  }

  const placeOfSupply = input.billedPartyGstin
    ? input.billedPartyGstin.slice(0, 2)
    : input.originStateCode;
  const zero = { cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 0 };

  if (gstRateBps === 0 || taxablePaise === 0) {
    return { taxType: 'NONE', placeOfSupply, ...zero, totalTaxPaise: 0 };
  }

  if (placeOfSupply !== supplierStateCode) {
    const igstPaise = Math.round((taxablePaise * gstRateBps) / 10_000);
    return { taxType: 'IGST', placeOfSupply, ...zero, igstPaise, totalTaxPaise: igstPaise };
  }

  const half = Math.round((taxablePaise * gstRateBps) / 20_000);
  if (stateByCode(placeOfSupply)?.utgst) {
    return {
      taxType: 'CGST_UTGST',
      placeOfSupply,
      ...zero,
      cgstPaise: half,
      utgstPaise: half,
      totalTaxPaise: half * 2,
    };
  }
  return {
    taxType: 'CGST_SGST',
    placeOfSupply,
    ...zero,
    cgstPaise: half,
    sgstPaise: half,
    totalTaxPaise: half * 2,
  };
}

/** e.g. 500 → "5%", 250 → "2.5%". */
export function formatGstRate(bps: number): string {
  return `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
}
