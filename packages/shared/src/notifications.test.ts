import { describe, expect, it } from 'vitest';
import {
  claimClosedText,
  DEFAULT_NOTIFICATION_TEMPLATES,
  indianMobile,
  leaseholderWorkText,
  notificationSettingsSchema,
  renderTemplate,
  requestDeclinedText,
  resolveNotificationSettings,
  staffDigestText,
  templateProblems,
} from './notifications';

describe('notifications', () => {
  it('is off, in English, with Railivo’s wording until a company changes it', () => {
    const s = resolveNotificationSettings(null);
    expect(s.enabled).toBe(false);
    expect(s.language).toBe('en');
    expect(s.events.ARRIVED).toEqual({ consignor: false, consignee: true });
    expect(s.templates.DELIVERED.hi).toBe(DEFAULT_NOTIFICATION_TEMPLATES.DELIVERED.hi);
    expect(s.customised.DELIVERED).toEqual([]);
  });

  it('keeps the company’s own wording and choices', () => {
    const s = resolveNotificationSettings({
      enabled: true,
      language: 'hi',
      events: { ARRIVED: { consignor: true, consignee: false } },
      templates: { LOADED: { en: 'Loaded {number} on {train}', hi: '' } },
    });
    expect(s.events.ARRIVED).toEqual({ consignor: true, consignee: false });
    expect(s.templates.LOADED.en).toBe('Loaded {number} on {train}');
    expect(s.templates.LOADED.hi).toBe(DEFAULT_NOTIFICATION_TEMPLATES.LOADED.hi);
    expect(s.customised.LOADED).toEqual(['en']);
  });

  it('fills templates from the bilty and leaves no gaps for missing values', () => {
    expect(
      renderTemplate(DEFAULT_NOTIFICATION_TEMPLATES.LOADED.en, {
        company: 'Naad',
        number: 'NL/1',
        train: null,
        to: 'Howrah',
      }),
    ).toBe('Naad: The parcels of bilty NL/1 are loaded on train to Howrah.');
    expect(renderTemplate('Track: {track_link} .', { track_link: '' })).toBe('Track:.');
  });

  it('refuses placeholders it can’t fill', () => {
    expect(templateProblems('Hi {consignee}, {otp} {number}')).toEqual(['otp']);
    expect(
      notificationSettingsSchema.safeParse({ templates: { LOADED: { en: 'Hi {name}' } } }).success,
    ).toBe(false);
    expect(
      notificationSettingsSchema.safeParse({ templates: { LOADED: { en: 'Hi {consignee}' } } })
        .success,
    ).toBe(true);
  });

  it('recognises Indian mobile numbers', () => {
    expect(indianMobile('+91 98765 43210')).toBe('9876543210');
    expect(indianMobile('09876543210')).toBe('9876543210');
    expect(indianMobile('12345')).toBeNull();
    expect(indianMobile(null)).toBeNull();
  });
});

describe('staff task digest', () => {
  it('greets by first name, counts tasks, and adds the link when known', () => {
    const v = {
      name: 'Asha  Mehta',
      open: 5,
      overdue: 2,
      dueToday: 1,
      link: 'https://x.test/admin/tasks',
    };
    expect(staffDigestText('en', v)).toBe(
      'Good morning Asha. You have 5 open tasks: 2 overdue, 1 due today. https://x.test/admin/tasks',
    );
    expect(staffDigestText('en', { ...v, open: 1, link: null })).toBe(
      'Good morning Asha. You have 1 open task: 2 overdue, 1 due today.',
    );
    expect(staffDigestText('hi', v)).toContain('नमस्ते Asha');
  });

  it('is off by default at 9 am, and keeps the hour in the morning', () => {
    expect(resolveNotificationSettings({}).staffDigest).toEqual({ enabled: false, hour: 9 });
    expect(
      notificationSettingsSchema.safeParse({ staffDigest: { enabled: true, hour: 14 } }).success,
    ).toBe(false);
  });
});

describe('leaseholder work message', () => {
  it('names the work, route and date, and adds the link when known', () => {
    const v = {
      company: 'Naad Logistics',
      number: 'NL/REQ/26-27/0007',
      route: 'RJT → HWH',
      wantedBy: '15 Nov',
      link: 'https://x.test/leaseholder',
    };
    expect(leaseholderWorkText('en', v)).toBe(
      'Naad Logistics: new work for you, NL/REQ/26-27/0007, RJT → HWH, by 15 Nov. Please accept or give it back. https://x.test/leaseholder',
    );
    expect(leaseholderWorkText('en', { ...v, wantedBy: null, link: null })).toBe(
      'Naad Logistics: new work for you, NL/REQ/26-27/0007, RJT → HWH. Please accept or give it back.',
    );
    expect(leaseholderWorkText('hi', v)).toContain('नया काम NL/REQ/26-27/0007');
  });
});

describe('request declined message', () => {
  it('apologises with the number and route, and gives the number to call', () => {
    const v = {
      company: 'Naad',
      number: 'NL/REQ/26-27/0009',
      route: 'RJT → HWH',
      phone: '9227000000',
    };
    expect(requestDeclinedText('en', v)).toBe(
      'Naad: sorry, we could not take your request NL/REQ/26-27/0009 (RJT → HWH). Please call 9227000000 for another date or route.',
    );
    expect(requestDeclinedText('en', { ...v, phone: null })).toBe(
      'Naad: sorry, we could not take your request NL/REQ/26-27/0009 (RJT → HWH).',
    );
    expect(requestDeclinedText('hi', v)).toContain('NL/REQ/26-27/0009');
  });
});

describe('claim closed message', () => {
  const v = {
    company: 'Naad Logistics',
    number: 'NL/CLM/26-27/0001',
    bilty: 'NL/RJT/26-27/0007',
    note: 'Credit note on next bill',
    phone: '9800000000',
  };
  it('gives the amount when settled and the reason when rejected', () => {
    expect(claimClosedText('en', { ...v, settled: '₹1,500.00' })).toBe(
      'Naad Logistics: your claim NL/CLM/26-27/0001 on bilty NL/RJT/26-27/0007 is settled for ₹1,500.00 (Credit note on next bill). Questions? Call 9800000000.',
    );
    expect(claimClosedText('en', { ...v, settled: null, phone: null })).toBe(
      'Naad Logistics: your claim NL/CLM/26-27/0001 on bilty NL/RJT/26-27/0007 was not accepted. Reason: Credit note on next bill.',
    );
    expect(claimClosedText('hi', { ...v, settled: null })).toContain('स्वीकार नहीं हुआ');
  });
});
