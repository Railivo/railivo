/**
 * Bilty numbers (docs/PLAN.md section 9a). One series per branch + mode, restarting at the
 * start of each Indian financial year (1 April – 31 March).
 */

/** Financial year label for a date, e.g. 2026-10-18 → "26-27", 2027-02-01 → "26-27". */
export function financialYear(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : date;
  const year = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? year : year - 1;
  const two = (n: number) => String(n % 100).padStart(2, '0');
  return `${two(start)}-${two(start + 1)}`;
}

export const NUMBER_TOKENS = ['{TENANT}', '{BRANCH}', '{MODE}', '{FY}', '{SEQ}'] as const;
export const DEFAULT_NUMBER_TEMPLATE = '{TENANT}/{BRANCH}/{MODE}/{FY}/{SEQ}';

export interface NumberParts {
  tenant: string;
  branch: string;
  mode: string;
  fy: string;
  seq: number;
  /** Minimum digits for the sequence, zero-padded. */
  padding: number;
}

/** Problems with a template, so the admin is told before saving it. */
export function numberTemplateProblems(template: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!template.includes('{SEQ}'))
    errors.push('The format must include {SEQ}, the running number.');
  const unknown = template
    .match(/\{[^}]*\}/g)
    ?.filter((t) => !(NUMBER_TOKENS as readonly string[]).includes(t));
  if (unknown?.length) errors.push(`Unknown placeholder ${unknown.join(', ')}.`);
  if (!template.includes('{FY}')) {
    warnings.push(
      'Without {FY}, numbers restart each April and repeat earlier years’ numbers (e.g. two NL/RJT/RAIL/0001).',
    );
  }
  if (!template.includes('{BRANCH}')) {
    warnings.push('Without {BRANCH}, two branches can issue the same number.');
  }
  if (!template.includes('{MODE}')) {
    warnings.push('Without {MODE}, rail, road and air bilties can have the same number.');
  }
  return { errors, warnings };
}

export function formatBiltyNumber(template: string, parts: NumberParts): string {
  return template
    .replaceAll('{TENANT}', parts.tenant)
    .replaceAll('{BRANCH}', parts.branch)
    .replaceAll('{MODE}', parts.mode)
    .replaceAll('{FY}', parts.fy)
    .replaceAll('{SEQ}', String(parts.seq).padStart(parts.padding, '0'));
}
