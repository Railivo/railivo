import { z } from 'zod';
import type { ShipmentStatus } from './statuses';

/**
 * Customer notifications (docs/PLAN.md 5.9, milestone 4). The consignor and consignee hear about
 * each step of their bilty by WhatsApp, falling back to SMS. Each company switches messages on,
 * chooses which steps go to whom, and edits the wording in English and Hindi. Every message and
 * what happened to it is kept on the bilty.
 */

export const NOTIFICATION_EVENTS = [
  'BILTY_CREATED',
  'LOADED',
  'ARRIVED',
  'READY_FOR_COLLECTION',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'ON_HOLD',
  'RETURNING',
  'TRAIN_CHANGED',
  'TRAIN_LATE',
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEvent, string> = {
  BILTY_CREATED: 'Bilty booked',
  LOADED: 'Loaded on the train',
  ARRIVED: 'Arrived at destination',
  READY_FOR_COLLECTION: 'Ready for collection',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  ON_HOLD: 'Put on hold by the office',
  RETURNING: 'Sent back to origin',
  TRAIN_CHANGED: 'Missed the train, moved to another',
  TRAIN_LATE: 'Train running late',
};

/**
 * Office actions on a stuck bilty that tell the customer, with the reason given (decision 0056).
 * Sent from the action, not the status: a hold while a price waits for approval stays internal.
 */
export const EXCEPTION_NOTIFICATION_EVENTS = {
  HOLD: 'ON_HOLD',
  RETURN: 'RETURNING',
} as const satisfies Record<string, NotificationEvent>;

/** The status a bilty moves into that sends each message (booking is sent on creation). */
export const NOTIFICATION_EVENT_FOR_STATUS: Partial<Record<ShipmentStatus, NotificationEvent>> = {
  HANDED_TO_RAIL: 'LOADED',
  ARRIVED_AT_DESTINATION: 'ARRIVED',
  READY_FOR_COLLECTION: 'READY_FOR_COLLECTION',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
};

export const NOTIFICATION_RECIPIENTS = ['CONSIGNOR', 'CONSIGNEE'] as const;
export type NotificationRecipient = (typeof NOTIFICATION_RECIPIENTS)[number];
export const NOTIFICATION_RECIPIENT_LABELS: Record<NotificationRecipient, string> = {
  CONSIGNOR: 'Consignor (sender)',
  CONSIGNEE: 'Consignee (receiver)',
};

export const NOTIFICATION_LANGUAGES = ['en', 'hi'] as const;
export type NotificationLanguage = (typeof NOTIFICATION_LANGUAGES)[number];
export const NOTIFICATION_LANGUAGE_LABELS: Record<NotificationLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
};

export const NOTIFICATION_CHANNELS = ['WHATSAPP', 'SMS', 'VOICE'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  VOICE: 'Voice call',
};

export const MESSAGE_STATUSES = ['QUEUED', 'SENDING', 'SENT', 'FAILED', 'NOT_SENT'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  QUEUED: 'Waiting to send',
  SENDING: 'Sending',
  SENT: 'Sent',
  FAILED: 'Failed',
  NOT_SENT: 'Not sent',
};

/** What a message can say, filled in from the bilty when it is sent. */
export const NOTIFICATION_PLACEHOLDERS = [
  { name: 'company', label: 'Your company name' },
  { name: 'number', label: 'Bilty number' },
  { name: 'from', label: 'From city' },
  { name: 'to', label: 'To city' },
  { name: 'packages', label: 'Number of packages' },
  { name: 'train', label: 'Train number (from the load)' },
  { name: 'consignor', label: 'Consignor name' },
  { name: 'consignee', label: 'Consignee name' },
  { name: 'departure', label: 'Departure date of the train (from the load)' },
  { name: 'arrival', label: 'Expected arrival date at the destination (from the load)' },
  { name: 'reason', label: 'Reason given by the office (hold, return, missed and late train)' },
  { name: 'track_link', label: 'Link to track the parcel (when your website address is set)' },
] as const;
export type NotificationPlaceholder = (typeof NOTIFICATION_PLACEHOLDERS)[number]['name'];
const PLACEHOLDER_NAMES: string[] = NOTIFICATION_PLACEHOLDERS.map((p) => p.name);

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<
  NotificationEvent,
  Record<NotificationLanguage, string>
> = {
  BILTY_CREATED: {
    en: '{company}: Bilty {number} booked from {from} to {to}, {packages} packages.',
    hi: '{company}: बिल्टी {number} {from} से {to} के लिए बुक हो गई है, {packages} पैकेज।',
  },
  LOADED: {
    en: '{company}: The parcels of bilty {number} are loaded on train {train} to {to}.',
    hi: '{company}: बिल्टी {number} के पार्सल ट्रेन {train} में {to} के लिए लोड हो गए हैं।',
  },
  ARRIVED: {
    en: '{company}: Bilty {number} has arrived at {to}.',
    hi: '{company}: बिल्टी {number} {to} पहुँच गई है।',
  },
  READY_FOR_COLLECTION: {
    en: '{company}: Bilty {number} is ready for collection at {to}. Please show this message.',
    hi: '{company}: बिल्टी {number} {to} पर लेने के लिए तैयार है। कृपया यह संदेश दिखाएँ।',
  },
  OUT_FOR_DELIVERY: {
    en: '{company}: Bilty {number} is out for delivery.',
    hi: '{company}: बिल्टी {number} डिलीवरी के लिए निकल गई है।',
  },
  DELIVERED: {
    en: '{company}: Bilty {number} has been delivered. Thank you.',
    hi: '{company}: बिल्टी {number} डिलीवर हो गई है। धन्यवाद।',
  },
  ON_HOLD: {
    en: '{company}: Bilty {number} is on hold: {reason}. Please call us so we can send it on.',
    hi: '{company}: बिल्टी {number} रोकी गई है: {reason}। कृपया हमें कॉल करें ताकि हम इसे आगे भेज सकें।',
  },
  RETURNING: {
    en: '{company}: Bilty {number} is being sent back to {from}: {reason}.',
    hi: '{company}: बिल्टी {number} वापस {from} भेजी जा रही है: {reason}।',
  },
  TRAIN_CHANGED: {
    en: '{company}: Bilty {number} missed its train ({reason}). It now goes on train {train} on {departure} to {to}.',
    hi: '{company}: बिल्टी {number} की ट्रेन छूट गई ({reason})। अब यह {departure} को ट्रेन {train} से {to} जाएगी।',
  },
  TRAIN_LATE: {
    en: '{company}: Train {train} with bilty {number} is running late ({reason}). It is now expected at {to} on {arrival}.',
    hi: '{company}: ट्रेन {train} में बिल्टी {number} देर से चल रही है ({reason})। अब यह {arrival} को {to} पहुँचने की उम्मीद है।',
  },
};

/** Who hears about each step until the company changes it. */
export const DEFAULT_NOTIFICATION_EVENTS: Record<
  NotificationEvent,
  Record<'consignor' | 'consignee', boolean>
> = {
  BILTY_CREATED: { consignor: true, consignee: true },
  LOADED: { consignor: true, consignee: true },
  ARRIVED: { consignor: false, consignee: true },
  READY_FOR_COLLECTION: { consignor: false, consignee: true },
  OUT_FOR_DELIVERY: { consignor: false, consignee: true },
  DELIVERED: { consignor: true, consignee: true },
  ON_HOLD: { consignor: true, consignee: false },
  RETURNING: { consignor: true, consignee: true },
  TRAIN_CHANGED: { consignor: true, consignee: true },
  TRAIN_LATE: { consignor: true, consignee: true },
};

/** Steps that send the consignee a delivery code when codes are on. */
export const DELIVERY_OTP_EVENTS: readonly NotificationEvent[] = [
  'READY_FOR_COLLECTION',
  'OUT_FOR_DELIVERY',
];

/** Added to those messages; the code itself is never kept in the message log. */
export const DELIVERY_CODE_LINES: Record<NotificationLanguage, string> = {
  en: 'Delivery code: {otp}. Share it only when you receive the parcel.',
  hi: 'डिलीवरी कोड: {otp}। पार्सल मिलने पर ही बताएँ।',
};

/** How the code shows in the message log. */
export const DELIVERY_CODE_MASK = '••••';

/** Wrong codes allowed before a new one must be sent. */
export const DELIVERY_OTP_MAX_TRIES = 5;

/** Placeholders in a template that Railivo can't fill. */
export function templateProblems(body: string): string[] {
  const used = [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1] ?? '');
  return [...new Set(used.filter((n) => !PLACEHOLDER_NAMES.includes(n)))];
}

/** Fills a template; an empty value leaves no stray spaces or dangling words. */
export function renderTemplate(
  body: string,
  values: Partial<Record<NotificationPlaceholder, string | number | null | undefined>>,
): string {
  return body
    .replace(/\{([a-z_]+)\}/g, (_, name: string) => {
      const v = values[name as NotificationPlaceholder];
      return v === null || v === undefined ? '' : String(v);
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,।])/g, '$1')
    .trim();
}

/** An Indian mobile number as 10 digits, or null if it isn't one. */
export function indianMobile(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  const local = ten.length === 11 && ten.startsWith('0') ? ten.slice(1) : ten;
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

const template = z
  .string()
  .trim()
  .max(900, 'Keep a message under 900 characters')
  .superRefine((body, ctx) => {
    const bad = templateProblems(body);
    if (bad.length) {
      ctx.addIssue({
        code: 'custom',
        message: `Railivo can't fill ${bad.map((b) => `{${b}}`).join(', ')}`,
      });
    }
  });

export const notificationSettingsSchema = z
  .object({
    /** Off until the company switches it on; nothing is sent while off. */
    enabled: z.boolean().default(false),
    /**
     * Delivery needs the code sent to the consignee when the parcel is ready or out for delivery
     * (docs/PLAN.md 5.6). Only ops or an admin can deliver without it.
     */
    deliveryOtp: z.boolean().default(false),
    language: z.enum(NOTIFICATION_LANGUAGES).default('en'),
    events: z
      .partialRecord(
        z.enum(NOTIFICATION_EVENTS),
        z.object({ consignor: z.boolean(), consignee: z.boolean() }),
      )
      .default({}),
    /** The company's own wording; an empty or missing one uses Railivo's. */
    templates: z
      .partialRecord(
        z.enum(NOTIFICATION_EVENTS),
        z.partialRecord(
          z.enum(NOTIFICATION_LANGUAGES),
          z.preprocess(
            (v) => (typeof v === 'string' && !v.trim() ? undefined : v),
            template.optional(),
          ),
        ),
      )
      .default({}),
    /**
     * A morning message to each staff member with their open, overdue and due-today tasks
     * (decision 0034). Separate from customer messages; needs the person's mobile on their login.
     */
    staffDigest: z
      .object({
        enabled: z.boolean().default(false),
        /** Hour of the day in India time, from 6 to 11 in the morning. */
        hour: z.coerce.number().int().min(6, 'From 6 am').max(11, 'Until 11 am').default(9),
      })
      .default({ enabled: false, hour: 9 }),
  })
  .superRefine((s, ctx) => {
    if (s.deliveryOtp && !s.enabled) {
      ctx.addIssue({
        code: 'custom',
        path: ['deliveryOtp'],
        message: 'Switch messages on first: the delivery code is sent by message',
      });
    }
  });
export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;

export interface NotificationSettings {
  enabled: boolean;
  deliveryOtp: boolean;
  language: NotificationLanguage;
  events: Record<NotificationEvent, { consignor: boolean; consignee: boolean }>;
  /** The wording used for each step and language: the company's, or Railivo's. */
  templates: Record<NotificationEvent, Record<NotificationLanguage, string>>;
  /** Which of those the company wrote itself. */
  customised: Record<NotificationEvent, NotificationLanguage[]>;
  staffDigest: { enabled: boolean; hour: number };
}

export interface NotificationSettingsDto extends NotificationSettings {
  /** How messages leave Railivo on this server: not connected yet, or a provider. */
  provider: { name: string; connected: boolean };
}

export function resolveNotificationSettings(stored: unknown): NotificationSettings {
  const parsed = notificationSettingsSchema.safeParse(stored ?? {});
  const s = parsed.success ? parsed.data : notificationSettingsSchema.parse({});
  const events = {} as NotificationSettings['events'];
  const templates = {} as NotificationSettings['templates'];
  const customised = {} as NotificationSettings['customised'];
  for (const e of NOTIFICATION_EVENTS) {
    events[e] = s.events[e] ?? DEFAULT_NOTIFICATION_EVENTS[e];
    const own = s.templates[e] ?? {};
    templates[e] = {
      en: own.en || DEFAULT_NOTIFICATION_TEMPLATES[e].en,
      hi: own.hi || DEFAULT_NOTIFICATION_TEMPLATES[e].hi,
    };
    customised[e] = NOTIFICATION_LANGUAGES.filter((l) => Boolean(own[l]));
  }
  return {
    enabled: s.enabled,
    deliveryOtp: s.enabled && s.deliveryOtp,
    language: s.language,
    events,
    templates,
    customised,
    staffDigest: s.staffDigest,
  };
}

/** The hours a company can choose for the staff task digest. */
export const STAFF_DIGEST_HOURS = [6, 7, 8, 9, 10, 11] as const;

export interface StaffDigestValues {
  name: string;
  open: number;
  overdue: number;
  dueToday: number;
  /** Where to open the task list, when the server knows its web address. */
  link: string | null;
}

/** The staff task digest, in the company's language (decision 0034). */
export function staffDigestText(language: NotificationLanguage, v: StaffDigestValues): string {
  const first = v.name.trim().split(/\s+/)[0] || v.name;
  const lines =
    language === 'hi'
      ? `नमस्ते ${first}। आज आपके ${v.open} काम खुले हैं: ${v.overdue} समय से पीछे, ${v.dueToday} आज पूरे करने हैं।`
      : `Good morning ${first}. You have ${v.open} open ${v.open === 1 ? 'task' : 'tasks'}: ${v.overdue} overdue, ${v.dueToday} due today.`;
  return v.link ? `${lines} ${v.link}` : lines;
}

/** One message on a bilty's log. */
export interface NotificationMessageDto {
  id: string;
  event: NotificationEvent;
  recipient: NotificationRecipient;
  mobile: string;
  language: NotificationLanguage;
  body: string;
  channel: NotificationChannel | null;
  status: MessageStatus;
  attempts: number;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface LeaseholderWorkValues {
  company: string;
  number: string;
  route: string;
  wantedBy: string | null;
  /** Where they answer, when the server knows its web address. */
  link: string | null;
}

/** Tells a leaseholder that work was given to them (decision 0043). No customer details. */
export function leaseholderWorkText(
  language: NotificationLanguage,
  v: LeaseholderWorkValues,
): string {
  const when = v.wantedBy ? (language === 'hi' ? `, ${v.wantedBy} तक` : `, by ${v.wantedBy}`) : '';
  const text =
    language === 'hi'
      ? `${v.company}: आपके लिए नया काम ${v.number}, ${v.route}${when}। स्वीकार करें या लौटाएँ।`
      : `${v.company}: new work for you, ${v.number}, ${v.route}${when}. Please accept or give it back.`;
  return v.link ? `${text} ${v.link}` : text;
}

/**
 * Tells a website or portal customer that their request couldn't be taken (decision 0045). The
 * office's own reason stays internal; the customer is asked to call.
 */
export function requestDeclinedText(
  language: NotificationLanguage,
  v: { company: string; number: string; route: string; phone: string | null },
): string {
  const call = v.phone
    ? language === 'hi'
      ? ` दूसरी तारीख या रूट के लिए ${v.phone} पर कॉल करें।`
      : ` Please call ${v.phone} for another date or route.`
    : '';
  return language === 'hi'
    ? `${v.company}: क्षमा करें, हम आपका अनुरोध ${v.number} (${v.route}) नहीं ले सके।${call}`
    : `${v.company}: sorry, we could not take your request ${v.number} (${v.route}).${call}`;
}

/**
 * Tells the customer their claim is closed (decision 0053): the amount and how when settled, the
 * office's reason when rejected (the customer sees that reason in their portal too).
 */
export function claimClosedText(
  language: NotificationLanguage,
  v: {
    company: string;
    number: string;
    bilty: string;
    settled: string | null;
    note: string;
    phone: string | null;
  },
): string {
  const call = v.phone
    ? language === 'hi'
      ? ` प्रश्न हों तो ${v.phone} पर कॉल करें।`
      : ` Questions? Call ${v.phone}.`
    : '';
  if (v.settled) {
    return language === 'hi'
      ? `${v.company}: बिल्टी ${v.bilty} पर आपका क्लेम ${v.number} ${v.settled} में निपटाया गया (${v.note}).${call}`
      : `${v.company}: your claim ${v.number} on bilty ${v.bilty} is settled for ${v.settled} (${v.note}).${call}`;
  }
  return language === 'hi'
    ? `${v.company}: बिल्टी ${v.bilty} पर आपका क्लेम ${v.number} स्वीकार नहीं हुआ। कारण: ${v.note}.${call}`
    : `${v.company}: your claim ${v.number} on bilty ${v.bilty} was not accepted. Reason: ${v.note}.${call}`;
}
