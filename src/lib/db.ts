import { PGlite } from '@electric-sql/pglite';
import { Pool, type PoolConfig } from 'pg';
import { readFileSync } from 'node:fs';
import path from 'node:path';
type Result = { rows: Record<string, any>[] };
export type Query = (sql: string, params?: any[]) => Promise<Result>;
type Database = { query: Query; transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T> };
export const getDatabaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
export const isDemo = () => process.env.DEMO_MODE === 'true' || (process.env.DEMO_MODE === undefined && !getDatabaseUrl() && !process.env.AUTH0_DOMAIN && !process.env.OIDC_ISSUER_URL);

/**
 * Strips `sslmode` from only the query-string portion of a Postgres URL without
 * parsing or re-encoding credentials (which may contain raw special characters).
 */
export function stripSslMode(raw: string): string {
  const q = raw.indexOf('?');
  if (q === -1) return raw;
  const kept = raw
    .slice(q + 1)
    .split('&')
    .filter(p => p && !/^sslmode=/i.test(p));
  return kept.length ? `${raw.slice(0, q)}?${kept.join('&')}` : raw.slice(0, q);
}

export function buildPoolOptions(rawUrl: string, caCertPath = process.env.POSTGRES_SSL_CA_PATH): PoolConfig {
  const poolOptions: PoolConfig = { connectionString: rawUrl, max: 10 };
  if (caCertPath) {
    const ca = readFileSync(caCertPath, 'utf8');
    poolOptions.connectionString = stripSslMode(rawUrl);
    poolOptions.ssl = {
      ca,
      rejectUnauthorized: true,
    };
  }
  return poolOptions;
}

const globalDb = globalThis as unknown as { unityDb?: Promise<Database> };
export async function db(): Promise<Database> {
  if (!globalDb.unityDb) globalDb.unityDb = initialize().catch(e => { globalDb.unityDb = undefined; throw e; });
  return globalDb.unityDb;
}
async function initialize(): Promise<Database> {
  let database: Database;
  const rawUrl = getDatabaseUrl();
  if (rawUrl) {
    const pool = new Pool(buildPoolOptions(rawUrl));
    database = { query: (s, p) => pool.query(s, p), transaction: async fn => {
      const client = await pool.connect();
      try { await client.query('BEGIN'); const result = await fn((s, p) => client.query(s, p)); await client.query('COMMIT'); return result; }
      catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    } };
  } else {
    if (!isDemo()) throw new Error('DATABASE_URL is required outside demo mode.');
    const pg = new PGlite(path.resolve(/* turbopackIgnore: true */ process.env.PGLITE_DATA_DIR || '.data/unityfund'));
    database = { query: (s, p) => pg.query(s, p), transaction: fn => pg.transaction(tx => fn((s, p) => tx.query(s, p))) };
  }
  await database.transaction(async q => {
    const schema = `CREATE TABLE IF NOT EXISTS uf_users (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('fundraiser','donee','user_admin','platform_manager')),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Suspended')), phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', permission TEXT NOT NULL DEFAULT 'Basic access', subject TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS uf_categories (id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Suspended')));
      CREATE TABLE IF NOT EXISTS uf_campaigns (id SERIAL PRIMARY KEY, owner_id INT NOT NULL REFERENCES uf_users(id), category_id INT NOT NULL REFERENCES uf_categories(id), title TEXT NOT NULL, description TEXT NOT NULL,
      goal NUMERIC(12,2) NOT NULL CHECK(goal > 0), raised NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK(raised >= 0), status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Disabled','Completed')),
      start_date DATE NOT NULL DEFAULT CURRENT_DATE, end_date DATE NOT NULL, image TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT 'Singapore', views INT NOT NULL DEFAULT 0, CHECK(end_date >= start_date));
      CREATE TABLE IF NOT EXISTS uf_favorites (user_id INT REFERENCES uf_users(id), campaign_id INT REFERENCES uf_campaigns(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(user_id,campaign_id));
      CREATE TABLE IF NOT EXISTS uf_donations (id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES uf_users(id), campaign_id INT NOT NULL REFERENCES uf_campaigns(id), amount NUMERIC(12,2) NOT NULL CHECK(amount > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), status TEXT NOT NULL DEFAULT 'Recorded');
      CREATE INDEX IF NOT EXISTS uf_campaign_owner ON uf_campaigns(owner_id);
      CREATE INDEX IF NOT EXISTS uf_donation_campaign ON uf_donations(campaign_id);
      CREATE INDEX IF NOT EXISTS uf_donation_date ON uf_donations(created_at);
      ALTER TABLE uf_campaigns ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;`;
    for (const statement of schema.split(';').filter(s=>s.trim())) await q(statement);
    if (!isDemo() || Number((await q('SELECT COUNT(*) AS count FROM uf_users')).rows[0].count)) return;
    const seed = `INSERT INTO uf_users(name,email,role,permission) VALUES
      ('Alex Morgan','alex@unityfund.demo','fundraiser','Campaign access'),('Sarah Chen','sarah@unityfund.demo','donee','Donation access'),('Jamie Taylor','admin@unityfund.demo','user_admin','Full access'),('Sam Rivera','manager@unityfund.demo','platform_manager','Platform access'),('Daniel Kim','daniel@unityfund.demo','donee','Donation access'),('Emily Wilson','emily@unityfund.demo','donee','Donation access'),('Michael Lee','michael@unityfund.demo','donee','Donation access');
      INSERT INTO uf_categories(name,description) VALUES ('Education','Open doors through access to learning.'),('Healthcare','Help people get the care they deserve.'),('Environment','Protect our planet, one community at a time.'),('Food & essentials','Bring everyday necessities to families.'),('Community','Build stronger, more connected communities.'),('Animal welfare','Give animals a safe and loving home.');`;
    for (const statement of seed.split(';').filter(s=>s.trim())) await q(statement);
    const campaigns = [
      ['A brighter future starts with a classroom','Help us give children in underserved communities a welcoming place to learn. Together, we can provide school supplies, books, and a classroom full of possibility.',1,25000,18450,24,'','Kampong Cham, Cambodia',1284],
      ['Clean water. Healthier communities.','Safe water changes everything. Support community-led wells and water filters that bring reliable, clean drinking water to families who need it most.',2,18000,12360,18,'','Siem Reap, Cambodia',956],
      ['Growing a greener tomorrow','Restore our shared green spaces. Every contribution helps plant native trees, care for urban gardens, and give the next generation a greener future.',3,10000,6800,32,'','Singapore',742],
      ['A warm meal, a little more hope','Join our community kitchen in delivering nourishing meals and essential groceries to local families. A little kindness can go a long way.',4,12000,4350,40,'','Singapore',620],
      ['Every paw deserves a home','Help our volunteer rescue team provide food, medical care, and safe shelter for abandoned animals while they wait for their forever families.',6,8000,8000,-3,'','Singapore',841],
      ['Together for our neighborhood','A community space for everyone. Help us bring neighbors together with an accessible garden, gathering space, and free weekend workshops.',5,15000,2850,52,'','Singapore',426]
    ];
    for (const [title, description, category, goal, raised, days, image, location, views] of campaigns) {
      await q(`INSERT INTO uf_campaigns(owner_id,title,description,category_id,goal,raised,end_date,start_date,image,location,views,status) VALUES(1,$1,$2,$3,$4,$5,CURRENT_DATE + $6::int,CURRENT_DATE - 60,$7,$8,$9,$10)`,[title,description,category,goal,raised,days,image,location,views,Number(days)<0?'Completed':'Active']);
    }
    // Demo ledger and campaign totals agree exactly; all statistics are calculated from these records.
    for (let c = 1; c <= campaigns.length; c++) {
      const total = Number(campaigns[c-1][4]);
      for (let n = 0; n < 12; n++) {
        const cents = Math.floor(total * 100 / 12) + (n === 11 ? (total * 100) % 12 : 0);
        await q(`INSERT INTO uf_donations(user_id,campaign_id,amount,created_at) VALUES($1,$2,$3,NOW() - ($4 * INTERVAL '1 day') - ($5 * INTERVAL '1 hour'))`,[[2,5,6,7][n%4],c,cents/100,n*4,c]);
      }
    }
    await q('INSERT INTO uf_favorites(user_id,campaign_id) VALUES (2,1),(2,2),(5,1),(6,1),(7,3)');
    await q("UPDATE uf_campaigns SET completed_at=end_date WHERE status='Completed'");
  });
  return database;
}
