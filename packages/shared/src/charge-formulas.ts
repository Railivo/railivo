import { BUILT_IN_FIELDS } from './custom-fields';
import { type FormulaScope, runFormula } from './formula';

/**
 * Formula charges (docs/PLAN.md 9d, 3F-2): a charge type can work out its own amount, e.g.
 * "Hamali = 5 * packages", "Insurance = declared_value * 0.002, minimum ₹50", or add itself
 * when a condition holds, e.g. "Door delivery ₹100 when delivery_type = 'DOOR'". The same code
 * runs in the bilty form's preview and in the API, which is the authority. Formulas give rupees.
 */

/** What a charge formula can use: the bilty's own fields (money in rupees, weight in kg). */
export const CHARGE_FORMULA_FIELDS = BUILT_IN_FIELDS.BILTY;
export const CHARGE_FORMULA_NAMES = CHARGE_FORMULA_FIELDS.map((f) => f.name);

export interface ChargeRule {
  id: string;
  name: string;
  isActive: boolean;
  /** Rupees, e.g. "5 * packages". Empty means a fixed default amount. */
  formula: string | null;
  defaultAmountPaise: number | null;
  /** Added by itself when this holds (or always, if empty and autoApply). */
  applyWhen: string | null;
  autoApply: boolean;
  minAmountPaise: number | null;
  maxAmountPaise: number | null;
  /** May the person booking change the worked-out amount? */
  allowOverride: boolean;
}

export interface ChargeLine {
  chargeTypeId?: string | null;
  name: string;
  amountPaise: number;
  note?: string | null;
  /** The person booking changed a worked-out amount (only if the charge type allows it). */
  overridden?: boolean;
}

export class ChargeFormulaError extends Error {}

/** Whether an automatic charge applies to this bilty. */
export function chargeApplies(rule: ChargeRule, scope: FormulaScope): boolean {
  if (!rule.isActive || !rule.autoApply) return false;
  if (!rule.applyWhen?.trim()) return true;
  try {
    return Boolean(runFormula(rule.applyWhen, scope));
  } catch (error) {
    throw new ChargeFormulaError(
      `${rule.name}: the condition could not be worked out (${(error as Error).message})`,
    );
  }
}

/** The amount in paise: the formula (or the default), within the minimum and maximum. */
export function chargeAmount(rule: ChargeRule, scope: FormulaScope): number {
  let paise: number;
  if (rule.formula?.trim()) {
    let value: unknown;
    try {
      value = runFormula(rule.formula, scope);
    } catch (error) {
      throw new ChargeFormulaError(
        `${rule.name}: the formula could not be worked out (${(error as Error).message})`,
      );
    }
    const rupees = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    paise = Math.round(rupees * 100);
  } else {
    paise = rule.defaultAmountPaise ?? 0;
  }
  if (rule.minAmountPaise != null) paise = Math.max(paise, rule.minAmountPaise);
  if (rule.maxAmountPaise != null) paise = Math.min(paise, rule.maxAmountPaise);
  return Math.max(0, paise);
}

/** Whether a charge type works its amount out (a formula, or added by itself). */
export function isCalculated(rule: ChargeRule): boolean {
  return Boolean(rule.formula?.trim()) || rule.autoApply;
}

/**
 * The bilty's charges after formulas: calculated lines get their worked-out amount (unless the
 * person booking changed it and that is allowed), automatic charges are added when their
 * condition holds, and a charge worth nothing is left off. Order is kept; added ones go last.
 */
export function applyChargeRules(
  lines: ChargeLine[],
  rules: ChargeRule[],
  scope: FormulaScope,
): (ChargeLine & { calculated: boolean })[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const out: (ChargeLine & { calculated: boolean })[] = [];
  for (const line of lines) {
    const rule = line.chargeTypeId ? byId.get(line.chargeTypeId) : undefined;
    if (!rule || !isCalculated(rule)) {
      out.push({ ...line, overridden: false, calculated: false });
      continue;
    }
    // An automatic charge whose condition no longer holds drops off.
    if (rule.autoApply && !chargeApplies(rule, scope)) continue;
    if (line.overridden && rule.allowOverride) {
      out.push({ ...line, overridden: true, calculated: true });
      continue;
    }
    const amountPaise = chargeAmount(rule, scope);
    if (amountPaise > 0) out.push({ ...line, amountPaise, overridden: false, calculated: true });
  }
  for (const rule of rules) {
    if (out.some((l) => l.chargeTypeId === rule.id)) continue;
    if (!chargeApplies(rule, scope)) continue;
    const amountPaise = chargeAmount(rule, scope);
    if (amountPaise > 0) {
      out.push({
        chargeTypeId: rule.id,
        name: rule.name,
        amountPaise,
        note: null,
        overridden: false,
        calculated: true,
      });
    }
  }
  return out;
}
