/** Next's standalone server may use its bind address in request.url. The Host
 * header is the browser-facing origin; production deployments can pin it with
 * APP_BASE_URL (also required for identity-provider callback registration). */
export function appOrigin(request: Request) {
  if (process.env.APP_BASE_URL) return new URL(process.env.APP_BASE_URL).origin;
  const url = new URL(request.url);
  return new URL(`${url.protocol}//${request.headers.get('host') || url.host}`).origin;
}
