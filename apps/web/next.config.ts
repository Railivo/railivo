import type { NextConfig } from 'next';

/**
 * Sent with every page (docs/security-review.md). No other site may frame Railivo (clickjacking),
 * forms only post back to Railivo, browsers don't guess file types, and links to other sites
 * don't carry Railivo addresses. Scripts aren't restricted here, since Next.js needs inline ones.
 */
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Photos are shrunk in the browser to a few hundred KB, but one that can't be shrunk may be
      // sent as taken; the API's limit is 10 MB.
      bodySizeLimit: '11mb',
    },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
