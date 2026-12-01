export function getBasePath(): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || process.env.APP_BASE_PATH || '';
  if (basePath && !/^\/[a-z][a-z0-9-]{2,30}$/.test(basePath)) {
    throw new Error(`Invalid application base path: ${basePath}`);
  }
  return basePath;
}

getBasePath();

/**
 * Prefixes a same-application path with the deployment base path.
 *
 * Pass an unprefixed, root-relative application path:
 *   appPath('/api/data')
 *
 * Do not use this helper for external URLs.
 */
export function appPath(path: `/${string}`): string {
  const basePath = getBasePath();

  if (!path.startsWith('/')) {
    throw new Error(`Application path must start with "/": ${path}`);
  }

  if (
    basePath &&
    (path === basePath || path.startsWith(`${basePath}/`))
  ) {
    throw new Error(
      `Pass an unprefixed path to appPath(); received: ${path}`,
    );
  }

  return `${basePath}${path}`;
}
