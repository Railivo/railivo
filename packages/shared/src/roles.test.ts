import { describe, expect, it } from 'vitest';
import { ADMIN_PANEL_ROLES, hasAnyRole } from './roles';

describe('hasAnyRole', () => {
  it('allows a user holding one of the roles', () => {
    expect(hasAnyRole(['AGENT', 'OPS'], ADMIN_PANEL_ROLES)).toBe(true);
  });

  it('rejects a user holding none of the roles', () => {
    expect(hasAnyRole(['CUSTOMER'], ADMIN_PANEL_ROLES)).toBe(false);
    expect(hasAnyRole([], ADMIN_PANEL_ROLES)).toBe(false);
  });
});
