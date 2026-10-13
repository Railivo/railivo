import { describe, expect, it } from 'vitest';
import { loginSchema } from './auth';

describe('loginSchema', () => {
  it('normalises email case and surrounding spaces', () => {
    const result = loginSchema.parse({
      tenantSlug: 'railivo',
      email: '  HQ@Railivo.com ',
      password: 'x',
    });
    expect(result.email).toBe('hq@railivo.com');
  });

  it('rejects an invalid email', () => {
    expect(
      loginSchema.safeParse({ tenantSlug: 'railivo', email: 'hq@', password: 'x' }).success,
    ).toBe(false);
  });
});
