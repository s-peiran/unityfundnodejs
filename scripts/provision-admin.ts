import { db, getDatabaseUrl } from '../src/lib/db';
import { entraSubject, entraTenantId } from '../src/lib/oidc-users';

const [, , email, name, objectId] = process.argv;
if (!getDatabaseUrl()) throw new Error('Set DATABASE_URL to your PostgreSQL database.');
if (!email?.includes('@')) {
  throw new Error('Usage: npm run provision-admin -- email@example.com "Full Name" [Entra user Object ID]');
}
const tenantId = entraTenantId();
const subject = tenantId ? entraSubject(tenantId, objectId) : undefined;
if (tenantId && !subject) throw new Error('Supply the Entra user Object ID after the name.');
if (!tenantId && objectId) throw new Error('An Entra user Object ID requires a tenant-specific Entra issuer.');

const database = await db();
const result = await database.query(
  `INSERT INTO uf_users(name,email,role,permission,subject)
    VALUES($1,$2,'user_admin','Full access',$3)
    ON CONFLICT(email) DO UPDATE
      SET role='user_admin',status='Active',permission='Full access',
          subject=COALESCE(EXCLUDED.subject,uf_users.subject)
      WHERE EXCLUDED.subject IS NULL OR uf_users.subject IS NULL OR uf_users.subject=EXCLUDED.subject
    RETURNING id`,
  [name || 'Workspace administrator', email, subject ?? null],
);
if (!result.rows.length) throw new Error('This account is already linked to another identity.');
console.log(subject ? 'Administrator provisioned for Entra sign-in.' : 'Administrator provisioned for sign-in with the matching verified email.');
process.exit(0);
