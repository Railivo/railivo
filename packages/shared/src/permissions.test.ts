import { describe, expect, it } from 'vitest';
import {
  accessRoleInputSchema,
  areasAbove,
  BUILT_IN_ROLES,
  can,
  effectivePermissions,
  FULL_ACCESS,
  levelsFor,
  NO_ACCESS,
} from './permissions';

const ops = BUILT_IN_ROLES.find((r) => r.key === 'OPS')?.permissions ?? NO_ACCESS;

describe('can', () => {
  it('treats each level as including the ones below it', () => {
    expect(can(ops, 'loads', 'FULL')).toBe(true);
    expect(can(ops, 'bilties', 'VIEW')).toBe(true);
    expect(can(ops, 'bilties', 'EDIT')).toBe(true);
    expect(can(ops, 'bilties', 'FULL')).toBe(false);
    expect(can(ops, 'users', 'VIEW')).toBe(false);
    expect(can(undefined, 'bilties')).toBe(false);
  });
});

describe('levels', () => {
  it('offers only the levels that mean something in each area', () => {
    expect(levelsFor('bilties')).toEqual(['NONE', 'VIEW', 'EDIT', 'FULL']);
    expect(levelsFor('settings')).toEqual(['NONE', 'VIEW', 'EDIT']);
    expect(levelsFor('reports')).toEqual(['NONE', 'VIEW', 'FULL']);
    expect(levelsFor('audit')).toEqual(['NONE', 'FULL']);
    expect(FULL_ACCESS.settings).toBe('EDIT');
  });

  it('snaps a level down to one the area offers', () => {
    const role = accessRoleInputSchema.parse({
      name: 'Clerk',
      kind: 'STAFF',
      permissions: { bilties: 'EDIT', reports: 'EDIT', audit: 'VIEW' },
    });
    expect(role.permissions).toMatchObject({
      bilties: 'EDIT',
      reports: 'VIEW',
      audit: 'NONE',
      rates: 'NONE',
    });
  });
});

describe('effectivePermissions', () => {
  it('applies a user override on top of the role', () => {
    const p = effectivePermissions(ops, { rates: 'EDIT', loads: 'VIEW' });
    expect(p.rates).toBe('EDIT');
    expect(p.loads).toBe('VIEW');
    expect(p.bilties).toBe('EDIT');
  });
});

describe('areasAbove', () => {
  it('lists the areas where someone would grant more than they have', () => {
    expect(areasAbove({ rates: 'EDIT', bilties: 'VIEW' }, ops)).toEqual(['rates']);
    expect(areasAbove(FULL_ACCESS, FULL_ACCESS)).toEqual([]);
  });
});
