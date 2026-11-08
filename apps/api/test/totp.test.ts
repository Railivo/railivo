import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  codeAt,
  hashRecoveryCode,
  newRecoveryCodes,
  newSecret,
  openSecret,
  sealSecret,
  stepAt,
  verifyCode,
} from '../src/auth/totp';

// RFC 6238 appendix B: the ASCII secret "12345678901234567890", SHA1, 8 digits.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('authenticator codes', () => {
  it('matches the RFC 6238 test vectors', () => {
    expect(codeAt(RFC_SECRET, stepAt(59_000), 8)).toBe('94287082');
    expect(codeAt(RFC_SECRET, stepAt(1_111_111_109_000), 8)).toBe('07081804');
    expect(codeAt(RFC_SECRET, stepAt(1_234_567_890_000), 8)).toBe('89005924');
    expect(codeAt(RFC_SECRET, stepAt(20_000_000_000_000), 8)).toBe('65353130');
  });

  it('round-trips base32', () => {
    const secret = newSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });

  it('accepts the current code and one step either side, once', () => {
    const secret = newSecret();
    const now = 1_800_000_000_000;
    const step = stepAt(now);
    expect(verifyCode(secret, codeAt(secret, step), null, now)).toBe(step);
    expect(verifyCode(secret, codeAt(secret, step - 1), null, now)).toBe(step - 1);
    expect(verifyCode(secret, codeAt(secret, step + 2), null, now)).toBeNull();
    // Used once: the same or an earlier step is refused.
    expect(verifyCode(secret, codeAt(secret, step), step, now)).toBeNull();
    expect(verifyCode(secret, 'abcdef', null, now)).toBeNull();
  });

  it('keeps secrets encrypted, and only the server secret opens them', () => {
    const sealed = sealSecret('JBSWY3DPEHPK3PXP', 'server-secret-one-0123456789-abcdef');
    expect(sealed).not.toContain('JBSWY3DP');
    expect(openSecret(sealed, 'server-secret-one-0123456789-abcdef')).toBe('JBSWY3DPEHPK3PXP');
    expect(() => openSecret(sealed, 'another-server-secret-0123456789-xyz')).toThrow();
  });

  it('makes one-time recovery codes that match however they are typed', () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(codes[0]).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
    const code = codes[0] as string;
    expect(hashRecoveryCode(code.toUpperCase().replace('-', ''))).toBe(hashRecoveryCode(code));
  });
});
