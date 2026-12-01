import { db, getDatabaseUrl } from '../src/lib/db';
const email=process.argv[2],name=process.argv[3]||'Workspace administrator';
if(!getDatabaseUrl())throw new Error('Set DATABASE_URL to your PostgreSQL database.');
if(!email||!email.includes('@'))throw new Error('Usage: npm run provision-admin -- email@example.com "Full Name"');
const database=await db();
await database.query(`INSERT INTO uf_users(name,email,role,permission) VALUES($1,$2,'user_admin','Full access') ON CONFLICT(email) DO UPDATE SET role='user_admin',status='Active',permission='Full access'`,[name,email]);
console.log('Administrator provisioned. Sign in with the matching verified Auth0 email.');
process.exit(0);
