import type { IDToken } from 'openid-client';
import { db } from './db';

const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const entraIssuer = /^https:\/\/login\.microsoftonline\.com\/([^/]+)\/v2\.0\/?$/i;

function normalizeGuid(value: unknown): string | undefined {
  return typeof value === 'string' && guid.test(value) ? value.toLowerCase() : undefined;
}

export function entraTenantId(): string | undefined {
  return normalizeGuid(process.env.OIDC_ISSUER_URL?.match(entraIssuer)?.[1]);
}

export function entraSubject(tenantId: string, objectId: unknown): string | undefined {
  const normalizedObjectId = normalizeGuid(objectId);
  return normalizedObjectId ? `entra:${tenantId}:${normalizedObjectId}` : undefined;
}

export async function oidcUserId(claims: IDToken | undefined): Promise<number | undefined> {
  const tenantId = entraTenantId();
  if (tenantId) {
    const subject = entraSubject(tenantId, claims?.oid);
    if (!claims?.sub || !subject || normalizeGuid(claims.tid) !== tenantId) {
      throw new Error('The Entra token must identify a user in the configured tenant.');
    }
    const result = await (await db()).query(
      "SELECT id FROM uf_users WHERE subject=$1 AND status='Active'",
      [subject],
    );
    return result.rows[0]?.id;
  }

  if (!claims?.sub || typeof claims.email !== 'string' || !claims.email || claims.email_verified !== true) {
    throw new Error('A verified email is required.');
  }
  const result = await (await db()).query(
    `UPDATE uf_users SET subject=$1 WHERE email=$2 AND status='Active'
      AND (subject IS NULL OR subject=$1) RETURNING id`,
    [claims.sub, claims.email],
  );
  return result.rows[0]?.id;
}
