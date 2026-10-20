import { describe, expect, it } from 'vitest';
import { changePasswordSchema, userCreateSchema } from './users';

const base = {
  name: 'Ravi',
  email: ' Ravi@Example.com ',
  password: 'long-enough-1',
};
const roleId = '01a15382-8626-71f4-aef6-feb31ea3e404';

describe('userCreateSchema', () => {
  it('accepts a user with a role and normalises the email', () => {
    const user = userCreateSchema.parse({ ...base, accessRoleId: roleId, phone: '' });
    expect(user.email).toBe('ravi@example.com');
    expect(user.phone).toBeUndefined();
    expect(user).toMatchObject({ superAdmin: false, permissionOverrides: {}, branchIds: [] });
  });

  it('needs a role unless the user is a super admin', () => {
    expect(userCreateSchema.safeParse(base).error?.issues[0]?.path).toEqual(['accessRoleId']);
    expect(userCreateSchema.safeParse({ ...base, superAdmin: true }).success).toBe(true);
  });

  it('keeps only real overrides, snapped to levels the area offers', () => {
    const user = userCreateSchema.parse({
      ...base,
      accessRoleId: roleId,
      permissionOverrides: { rates: 'EDIT', settings: 'FULL', audit: 'VIEW' },
    });
    expect(user.permissionOverrides).toEqual({ rates: 'EDIT', settings: 'EDIT', audit: 'NONE' });
  });

  it('refuses short passwords', () => {
    const result = userCreateSchema.safeParse({ ...base, accessRoleId: roleId, password: 'short' });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(['password']);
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
