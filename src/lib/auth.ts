import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes } from 'node:crypto';
import { getBasePath } from './app-path';
import { db, isDemo } from './db';
import type { User } from './types';

const globals = globalThis as unknown as { unitySecret?: string };

function secret() {
  const configured = process.env.SESSION_SECRET;
  if (!isDemo() && (!configured || configured.length < 32)) {
    throw new Error('A SESSION_SECRET of at least 32 characters is required.');
  }
  globals.unitySecret ??= randomBytes(32).toString('hex');
  return new TextEncoder().encode(configured || globals.unitySecret);
}

export async function sign(payload: Record<string, unknown>, expiry = '8h') {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiry)
    .sign(secret());
}

export async function verify(token: string) {
  return (await jwtVerify(token, secret(), { algorithms: ['HS256'] })).payload;
}

export function getAppName(): string {
  const basePath = getBasePath();
  const raw = process.env.APP_NAME || (basePath ? basePath.slice(1) : 'unityfund');
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-') || 'unityfund';
}

export function isSecureCookie(): boolean {
  const configured =
    process.env.APP_PUBLIC_ORIGIN ||
    process.env.APP_PUBLIC_URL ||
    process.env.APP_BASE_URL ||
    '';
  if (configured) return configured.startsWith('https://');
  return process.env.NODE_ENV === 'production' && !isDemo();
}

export const sessionCookieName = () =>
  isSecureCookie() ? `__Secure-${getAppName()}-session` : `${getAppName()}-session`;

export const oidcCookieName = () =>
  isSecureCookie() ? `__Secure-${getAppName()}-oidc` : `${getAppName()}-oidc`;

export const cookieOptions = () => ({
  httpOnly: true,
  secure: isSecureCookie(),
  sameSite: 'lax' as const,
  path: getBasePath() || '/',
  maxAge: 28800,
});

export const clearCookieOptions = () => ({
  ...cookieOptions(),
  maxAge: 0,
});

export async function currentUser(): Promise<User | null> {
  let id: number | undefined;
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (token) {
    try {
      id = Number((await verify(token)).id);
    } catch {
      return null;
    }
  } else if (isDemo()) {
    id = 1;
  }
  if (!id) return null;
  const result = await (await db()).query(
    "SELECT id,name,email,role,status,phone,address,permission FROM uf_users WHERE id=$1 AND status='Active'",
    [id],
  );
  return (result.rows[0] as User) || null;
}
