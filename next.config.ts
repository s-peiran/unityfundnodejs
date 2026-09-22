import type { NextConfig } from 'next';
const config: NextConfig = { output: 'standalone', serverExternalPackages: ['@electric-sql/pglite', 'pg'], devIndicators: false };
export default config;
