import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Photos are shrunk in the browser to a few hundred KB, but one that can't be shrunk may be
      // sent as taken; the API's limit is 10 MB.
      bodySizeLimit: '11mb',
    },
  },
};

export default nextConfig;
