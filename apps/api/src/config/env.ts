import { z } from 'zod';

const blank = (v: unknown) => (v === '' ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    /** Shared with the web server so it can forward the visitor's IP (see common/client-ip.ts). */
    PROXY_SHARED_SECRET: z.string().min(32).optional(),
    /** Number of proxies in front of the API (0 locally, usually 1 when hosted). */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    /**
     * Where photos and documents are kept (decision 0018): `local` files on this machine for
     * development and tests, or `s3` for Cloudflare R2 or any S3-compatible store.
     */
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('.data/uploads'),
    S3_ENDPOINT: optional(z.url()),
    S3_REGION: z.preprocess(blank, z.string().default('auto')),
    S3_BUCKET: optional(z.string()),
    S3_ACCESS_KEY_ID: optional(z.string()),
    S3_SECRET_ACCESS_KEY: optional(z.string()),
    /**
     * How customer messages leave Railivo (docs/PLAN.md 5.9): `none` records them as not sent
     * until a WhatsApp/SMS provider is connected; `log` prints them, for development.
     */
    NOTIFY_DRIVER: z.enum(['none', 'log']).default('none'),
    /** Razorpay (decision 0078): online payments are off until both keys are set. */
    RAZORPAY_KEY_ID: optional(z.string()),
    RAZORPAY_KEY_SECRET: optional(z.string()),
    /** Checks the webhook Razorpay sends when a payment is captured. */
    RAZORPAY_WEBHOOK_SECRET: optional(z.string()),
    /**
     * Email (decision 0079): `none` sends nothing, `log` prints who and what (development),
     * `zeptomail` sends through Zoho ZeptoMail with its Send Mail token.
     */
    EMAIL_DRIVER: z.enum(['none', 'log', 'zeptomail']).default('none'),
    ZEPTOMAIL_TOKEN: optional(z.string()),
    ZEPTOMAIL_URL: z.preprocess(blank, z.url().default('https://api.zeptomail.in/v1.1/email')),
    /** The address emails come from, on a domain verified in ZeptoMail, e.g. noreply@railivo.com. */
    EMAIL_FROM: optional(z.email()),
    EMAIL_FROM_NAME: z.preprocess(blank, z.string().default('Railivo')),
    /** The public website, for tracking links in messages, e.g. https://railivo.com. */
    PUBLIC_WEB_URL: optional(z.url()),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_DRIVER === 'zeptomail') {
      for (const key of ['ZEPTOMAIL_TOKEN', 'EMAIL_FROM'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is needed when EMAIL_DRIVER=zeptomail`,
          });
      }
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of [
        'S3_ENDPOINT',
        'S3_BUCKET',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is needed when STORAGE_DRIVER=s3`,
          });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
