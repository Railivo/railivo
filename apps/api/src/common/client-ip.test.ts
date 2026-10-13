import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { resolveClientIp } from './client-ip';

const SECRET = 'a'.repeat(40);

function fakeRequest(headers: Record<string, string>, ip = '10.0.0.5'): Request {
  return { ip, get: (name: string) => headers[name.toLowerCase()] } as unknown as Request;
}

describe('resolveClientIp', () => {
  it('trusts the forwarded IP when the secret matches', () => {
    const req = fakeRequest({
      'x-railivo-proxy-secret': SECRET,
      'x-railivo-client-ip': '203.0.113.7',
    });
    expect(resolveClientIp(req, SECRET)).toBe('203.0.113.7');
  });

  it('ignores the forwarded IP when the secret is wrong or missing', () => {
    const wrong = fakeRequest({
      'x-railivo-proxy-secret': 'b'.repeat(40),
      'x-railivo-client-ip': '203.0.113.7',
    });
    const missing = fakeRequest({ 'x-railivo-client-ip': '203.0.113.7' });
    expect(resolveClientIp(wrong, SECRET)).toBe('10.0.0.5');
    expect(resolveClientIp(missing, SECRET)).toBe('10.0.0.5');
  });

  it('ignores forwarding entirely when no secret is configured', () => {
    const req = fakeRequest({ 'x-railivo-proxy-secret': '', 'x-railivo-client-ip': '203.0.113.7' });
    expect(resolveClientIp(req, undefined)).toBe('10.0.0.5');
  });

  it('rejects a forwarded value that is not an IP address', () => {
    const req = fakeRequest({
      'x-railivo-proxy-secret': SECRET,
      'x-railivo-client-ip': 'not-an-ip',
    });
    expect(resolveClientIp(req, SECRET)).toBe('10.0.0.5');
  });
});
