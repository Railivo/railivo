import 'server-only';

export const config = {
  apiUrl: (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, ''),
  tenantSlug: process.env.TENANT_SLUG ?? 'railivo',
  /** Same value as the API's PROXY_SHARED_SECRET. Lets the API trust the forwarded visitor IP. */
  proxySharedSecret: process.env.PROXY_SHARED_SECRET,
  isProduction: process.env.NODE_ENV === 'production',
};
