import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { campaignInput, donationInput } from '../src/lib/validation';
import { oidcUserId } from '../src/lib/oidc-users';
mkdirSync('.data',{recursive:true});
process.env.DEMO_MODE='true';
process.env.DATABASE_URL='';
process.env.PGLITE_DATA_DIR=mkdtempSync('.data/test-');
const {db, stripSslMode, buildPoolOptions}=await import('../src/lib/db');
test('seeded PostgreSQL ledger matches campaign balances',async()=>{
  const database=await db();
  const result=await database.query('SELECT c.id FROM uf_campaigns c LEFT JOIN uf_donations d ON d.campaign_id=c.id GROUP BY c.id HAVING c.raised <> COALESCE(SUM(d.amount),0)');
  assert.equal(result.rows.length,0);
});
test('duplicate favorites are prevented by PostgreSQL',async()=>{
  const database=await db();
  await assert.rejects(database.query('INSERT INTO uf_favorites(user_id,campaign_id) VALUES(2,1)'));
  const result=await database.query('SELECT COUNT(*)::int AS count FROM uf_favorites WHERE user_id=2 AND campaign_id=1');
  assert.equal(result.rows[0].count,1);
});
test('Entra sign-in matches an active provisioned user by tenant and object ID', async () => {
  const tenant = '10000000-0000-4000-8000-000000000001';
  const objectId = '10000000-0000-4000-8000-000000000002';
  const issuer = `https://login.microsoftonline.com/${tenant}/v2.0`;
  const previousIssuer = process.env.OIDC_ISSUER_URL;
  process.env.OIDC_ISSUER_URL = issuer;
  try {
    const database = await db();
    const { rows: [user] } = await database.query(
      "INSERT INTO uf_users(name,email,role,subject) VALUES('Entra user',$1,'user_admin',$2) RETURNING id",
      ['entra@example.test', `entra:${tenant}:${objectId}`],
    );
    const claims = { iss: issuer, sub: 'pairwise-user', aud: 'client', exp: 5, iat: 1, tid: tenant, oid: objectId };
    assert.equal(await oidcUserId(claims), user.id);
    assert.equal(await oidcUserId({ ...claims, oid: tenant, email: 'entra@example.test', email_verified: true }), undefined);
    await assert.rejects(oidcUserId({ ...claims, oid: undefined }), /configured tenant/);
    await assert.rejects(oidcUserId({ ...claims, tid: objectId }), /configured tenant/);
    await database.query("UPDATE uf_users SET status='Suspended' WHERE id=$1", [user.id]);
    assert.equal(await oidcUserId(claims), undefined);
  } finally {
    if (previousIssuer === undefined) delete process.env.OIDC_ISSUER_URL;
    else process.env.OIDC_ISSUER_URL = previousIssuer;
  }
});
test('failed contribution transaction rolls back balance changes',async()=>{
  const database=await db();
  const before=(await database.query('SELECT raised FROM uf_campaigns WHERE id=1')).rows[0].raised;
  await assert.rejects(database.transaction(async q=>{
    await q('UPDATE uf_campaigns SET raised=raised+100 WHERE id=1');
    await q('INSERT INTO uf_donations(user_id,campaign_id,amount) VALUES(999999,1,100)');
  }));
  assert.equal((await database.query('SELECT raised FROM uf_campaigns WHERE id=1')).rows[0].raised,before);
});
test('contribution validation rejects negative, fractional-cent, and excessive amounts',()=>{
  for(const amount of [-1,0,0.001,1000001,NaN])assert.equal(donationInput.safeParse({campaign_id:1,amount}).success,false);
  assert.equal(donationInput.safeParse({campaign_id:1,amount:25.50}).success,true);
});
test('campaign validation rejects unsafe image protocols and invalid goals',()=>{
  const valid={title:'A brighter future',description:'Helping children have a safe place to learn.',goal:1000,category_id:1,end_date:'2027-01-01',location:'Singapore',image:''};
  assert.equal(campaignInput.safeParse(valid).success,true);
  assert.equal(campaignInput.safeParse({...valid,goal:-5}).success,false);
  assert.equal(campaignInput.safeParse({...valid,image:'javascript:alert(1)'}).success,false);
});
test('CNPG stripSslMode removes sslmode without re-encoding credentials or mangling params',()=>{
  assert.equal(
    stripSslMode('postgresql://u:p@ss:w%rd!$*@cluster-rw:5432/app?sslmode=require'),
    'postgresql://u:p@ss:w%rd!$*@cluster-rw:5432/app',
  );
  assert.equal(
    stripSslMode('postgresql://u:p@ss:w%rd!$*@cluster-rw:5432/app?sslmode=require&connect_timeout=5&application_name=uf'),
    'postgresql://u:p@ss:w%rd!$*@cluster-rw:5432/app?connect_timeout=5&application_name=uf',
  );
  assert.equal(
    stripSslMode('postgresql://u:p@cluster-rw:5432/app?connect_timeout=5&SSLMODE=verify-full'),
    'postgresql://u:p@cluster-rw:5432/app?connect_timeout=5',
  );
});
test('CNPG buildPoolOptions preserves explicit CA certificate on pg Client when URL had sslmode=require',()=>{
  const dir=mkdtempSync('.data/ca-');
  const caFile=path.join(dir,'ca.crt');
  const fakeCa='-----BEGIN CERTIFICATE-----\nCNPG_PRIVATE_CA\n-----END CERTIFICATE-----\n';
  writeFileSync(caFile,fakeCa);
  const options=buildPoolOptions('postgresql://app:s3cr!t@cluster-rw:5432/unityfund?sslmode=require&application_name=uf',caFile);
  assert.equal(options.connectionString,'postgresql://app:s3cr!t@cluster-rw:5432/unityfund?application_name=uf');
  const client=new Client(options) as unknown as {ssl:{ca:string;rejectUnauthorized:boolean}};
  assert.equal(client.ssl.ca,fakeCa);
  assert.equal(client.ssl.rejectUnauthorized,true);
});
