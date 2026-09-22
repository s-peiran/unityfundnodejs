import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes } from 'node:crypto';
import { db, isDemo } from './db';
import type { User } from './types';
const globals = globalThis as unknown as { unitySecret?: string };
function secret() {
  const configured = process.env.SESSION_SECRET;
  if (!isDemo() && (!configured || configured.length < 32)) throw new Error('A SESSION_SECRET of at least 32 characters is required.');
  globals.unitySecret ??= randomBytes(32).toString('hex');
  return new TextEncoder().encode(configured || globals.unitySecret);
}
export async function sign(payload: Record<string, unknown>, expiry = '8h') { return new SignJWT(payload).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime(expiry).sign(secret()); }
export async function verify(token: string) { return (await jwtVerify(token,secret(),{algorithms:['HS256']})).payload; }
export const cookieOptions = () => ({ httpOnly:true, secure:process.env.APP_BASE_URL?.startsWith('https://') || false, sameSite:'lax' as const, path:'/', maxAge:28800 });
export async function currentUser(): Promise<User | null> {
  let id: number | undefined;
  const token = (await cookies()).get('uf_session')?.value;
  if (token) { try { id = Number((await verify(token)).id); } catch { return null; } }
  else if (isDemo()) id = 1;
  if (!id) return null;
  const result = await (await db()).query('SELECT id,name,email,role,status,phone,address,permission FROM uf_users WHERE id=$1 AND status=\'Active\'',[id]);
  return result.rows[0] as User || null;
}
