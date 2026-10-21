import { balanceSide, formatInr } from '@railivo/shared';

/** A signed balance as "₹1,250.00 Dr" or "₹500.00 Cr". */
export function drCr(paise: number): string {
  if (paise === 0) return formatInr(0);
  return `${formatInr(Math.abs(paise))} ${balanceSide(paise)}`;
}
