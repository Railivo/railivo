import 'server-only';

export const config = {
  apiUrl: (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, ''),
  tenantSlug: process.env.TENANT_SLUG ?? 'railivo',
  isProduction: process.env.NODE_ENV === 'production',
};
