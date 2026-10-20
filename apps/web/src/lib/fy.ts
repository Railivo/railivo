import { financialYear } from '@railivo/shared';

/** Financial years for list filters (docs/PLAN.md 5.11): lists open on the current one. */

export function currentFy(): string {
  return financialYear(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
}

/** The current year and the two before it, newest first, e.g. 26-27, 25-26, 24-25. */
export function fyOptions(): { value: string; label: string }[] {
  const [start] = currentFy().split('-').map(Number);
  return [0, 1, 2].map((back) => {
    const a = (start as number) - back;
    const value = `${String(a).padStart(2, '0')}-${String(a + 1).padStart(2, '0')}`;
    return { value, label: `FY 20${value}` };
  });
}

/** The year a list shows: the one asked for, all years, or the current one by default. */
export function resolveFy(param: string | undefined): string | null {
  if (param === 'all') return null;
  if (param && /^\d{2}-\d{2}$/.test(param)) return param;
  return currentFy();
}
