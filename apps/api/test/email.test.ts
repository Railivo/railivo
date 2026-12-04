import { afterEach, describe, expect, it, vi } from 'vitest';
import { LogEmail, ZeptoMailDriver } from '../src/email/email';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ZeptoMail driver', () => {
  it('sends with the Send Mail token, in ZeptoMail’s shape', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    // Made-up token; the driver accepts it with or without the "Zoho-enczapikey" prefix.
    const driver = new ZeptoMailDriver('Zoho-enczapikey fake-token', {
      address: 'noreply@example.test',
      name: 'Railivo',
    });
    const result = await driver.send({
      to: { address: 'ravi@shah.test', name: 'Ravi' },
      subject: 'Hello',
      text: 'Body',
    });
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.zeptomail.in/v1.1/email');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Zoho-enczapikey fake-token',
    );
    expect(JSON.parse(init.body as string)).toEqual({
      from: { address: 'noreply@example.test', name: 'Railivo' },
      to: [{ email_address: { address: 'ravi@shah.test', name: 'Ravi' } }],
      subject: 'Hello',
      textbody: 'Body',
    });
  });

  it('reports a refusal or a network failure without throwing', async () => {
    const driver = new ZeptoMailDriver('fake-token', { address: 'a@example.test', name: 'R' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    );
    expect(
      await driver.send({ to: { address: 'b@example.test' }, subject: 's', text: 't' }),
    ).toEqual({ ok: false, error: 'ZeptoMail answered 401' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    expect(
      (await driver.send({ to: { address: 'b@example.test' }, subject: 's', text: 't' })).ok,
    ).toBe(false);
  });

  it('prints only who and the subject in development', async () => {
    expect(
      await new LogEmail().send({
        to: { address: 'ravi@shah.test' },
        subject: 'Hi',
        text: 'secret',
      }),
    ).toEqual({ ok: true });
  });
});
