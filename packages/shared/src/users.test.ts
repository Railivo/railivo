import { describe, expect, it } from 'vitest';
import { canManageRoles, changePasswordSchema, userCreateSchema } from './users';

const base = {
  name: 'Ravi',
  email: ' Ravi@Example.com ',
  password: 'long-enough-1',
};

describe('userCreateSchema', () => {
  it('accepts an ops user and normalises the email', () => {
    const user = userCreateSchema.parse({ ...base, roles: ['OPS'], phone: '' });
    expect(user.email).toBe('ravi@example.com');
    expect(user.phone).toBeUndefined();
  });

  it('requires an agent for agent and station-staff logins', () => {
    const result = userCreateSchema.safeParse({ ...base, roles: ['AGENT'] });
    expect(result.error?.issues[0]?.path).toEqual(['agentId']);
  });

  it('refuses short passwords and roles not given out yet', () => {
    const result = userCreateSchema.safeParse({ ...base, password: 'short', roles: ['CUSTOMER'] });
    expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual(['password', 'roles']);
  });
});

describe('changePasswordSchema', () => {
  it('requires a different new password', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'same-password-1',
      newPassword: 'same-password-1',
    });
    expect(result.success).toBe(false);
  });
});

describe('canManageRoles', () => {
  it('lets admins manage staff but only super admins manage super admins', () => {
    expect(canManageRoles(['ADMIN'], ['OPS', 'AGENT'])).toBe(true);
    expect(canManageRoles(['ADMIN'], ['SUPER_ADMIN'])).toBe(false);
    expect(canManageRoles(['SUPER_ADMIN'], ['SUPER_ADMIN'])).toBe(true);
    expect(canManageRoles(['OPS'], ['AGENT'])).toBe(false);
  });
});
