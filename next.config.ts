import type { NextConfig } from 'next';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || process.env.APP_BASE_PATH || '';

if (process.env.NODE_ENV === 'production' && !basePath) {
  throw new Error('NEXT_PUBLIC_BASE_PATH must be set for a production build');
}

if (basePath && !/^\/[a-z][a-z0-9-]{2,30}$/.test(basePath)) {
  throw new Error(`Invalid NEXT_PUBLIC_BASE_PATH: ${basePath}`);
}

const config: NextConfig = {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  output: 'standalone',
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  devIndicators: false,
};

export default config;
