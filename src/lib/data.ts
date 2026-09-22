import { db, isDemo } from './db';
import type { AppData, User, Campaign, Donation, Category } from './types';
export async function loadData(user: User): Promise<AppData> {
  const database = await db();
  const campaignRows = await database.query(`SELECT c.*,cat.name AS category,
    (SELECT COUNT(*)::int FROM uf_favorites f WHERE f.campaign_id=c.id) AS saves,
    (SELECT COUNT(DISTINCT user_id)::int FROM uf_donations d WHERE d.campaign_id=c.id) AS donors,
    EXISTS(SELECT 1 FROM uf_favorites f WHERE f.campaign_id=c.id AND f.user_id=$1) AS saved
    FROM uf_campaigns c JOIN uf_categories cat ON cat.id=c.category_id
    WHERE ($2='fundraiser' AND c.owner_id=$1) OR ($2='donee' AND (c.status='Active' OR EXISTS(SELECT 1 FROM uf_favorites f WHERE f.campaign_id=c.id AND f.user_id=$1))) OR $2 IN ('platform_manager','user_admin') ORDER BY c.id`,[user.id,user.role]);
  const donations = await database.query(`SELECT d.*,c.title,cat.name AS category,u.name FROM uf_donations d JOIN uf_campaigns c ON c.id=d.campaign_id JOIN uf_users u ON u.id=d.user_id JOIN uf_categories cat ON cat.id=c.category_id WHERE ($2='fundraiser' AND c.owner_id=$1) OR ($2='donee' AND d.user_id=$1) OR $2='platform_manager' ORDER BY d.created_at DESC`,[user.id,user.role]);
  const categories = await database.query('SELECT * FROM uf_categories ORDER BY id');
  const users = user.role==='user_admin' ? (await database.query('SELECT id,name,email,role,status,phone,address,permission FROM uf_users ORDER BY id')).rows : [];
  return JSON.parse(JSON.stringify({user,demo:isDemo(),generatedAt:Date.now(),campaigns:campaignRows.rows.map(c=>({...c,goal:Number(c.goal),raised:Number(c.raised)})) as Campaign[], donations:donations.rows.map(d=>({...d,amount:Number(d.amount)})) as Donation[],categories:categories.rows as Category[],users})) as AppData;
}
