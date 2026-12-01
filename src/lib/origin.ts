import { getBasePath } from './app-path';
import { isDemo } from './db';

/**
 * Resolves the browser-facing origin (`scheme://host[:port]`) without path.
 * Prefers trusted platform configuration (`APP_PUBLIC_ORIGIN`, `APP_PUBLIC_URL`,
 * or `APP_BASE_URL`). In non-demo production, refuses to derive security-sensitive
 * URLs from an unvalidated client `Host` header.
 */
export function publicOrigin(request: Request): string {
  const configured =
    process.env.APP_PUBLIC_ORIGIN ||
    process.env.APP_PUBLIC_URL ||
    process.env.APP_BASE_URL;
  if (configured) return new URL(configured).origin;
  if (process.env.NODE_ENV === 'production' && !isDemo()) {
    throw new Error('APP_PUBLIC_ORIGIN or APP_BASE_URL is required in production.');
  }
  const url = new URL(request.url);
  return new URL(`${url.protocol}//${request.headers.get('host') || url.host}`).origin;
}

export function appBase(request: Request): string {
  return `${publicOrigin(request)}${getBasePath()}`;
}

export function appUrl(request: Request, path: `/${string}`): URL {
  const basePath = getBasePath();
  if (!path.startsWith('/')) {
    throw new Error(`Application path must start with "/": ${path}`);
  }
  if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) {
    throw new Error(`Pass an unprefixed path to appUrl(); received: ${path}`);
  }
  if (basePath && path === '/') {
    return new URL(appBase(request));
  }
  if (basePath && path.startsWith('/?')) {
    return new URL(`${appBase(request)}${path.slice(1)}`);
  }
  return new URL(`${appBase(request)}${path}`);
}
