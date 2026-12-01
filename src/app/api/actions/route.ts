import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { currentUser, sign, cookieOptions, sessionCookieName } from '@/lib/auth';
import { db, isDemo } from '@/lib/db';
import { campaignInput, userInput, categoryInput, donationInput } from '@/lib/validation';
import type { Role } from '@/lib/types';
import { publicOrigin } from '@/lib/origin';
class HttpError extends Error { constructor(message:string,public status=400){super(message);} }
export async function POST(request: NextRequest) {
  const origin=request.headers.get('origin');
  if(!origin || origin!==publicOrigin(request)) return NextResponse.json({error:'Request origin not allowed.'},{status:403});
  try {
    const user=await currentUser();
    if(!user) throw new HttpError('Please sign in to continue.',401);
    const body=await request.json();
    const database=await db();
    const allow=(...roles:Role[])=>{if(!roles.includes(user.role)) throw new HttpError('Your account cannot perform this action.',403);};
    const id=Number(body.id);
    const requireId=()=>{if(!Number.isInteger(id)||id<1)throw new HttpError('Invalid record.');};
    switch(body.action){
      case 'switch-role': {
        if(!isDemo()) throw new HttpError('Demo account switching is disabled.',403);
        const result=await database.query('SELECT id FROM uf_users WHERE role=$1 AND status=\'Active\' ORDER BY id LIMIT 1',[body.role]);
        if(!result.rows.length) throw new HttpError('No active demo account for this role.');
        const response=NextResponse.json({ok:true});
        response.cookies.set(sessionCookieName(),await sign({id:result.rows[0].id}),cookieOptions());return response;
      }
      case 'campaign': {
        allow('fundraiser');
        const input=campaignInput.parse(body);
        await database.transaction(async q=>{
          const cat=await q('SELECT id FROM uf_categories WHERE id=$1 AND status=\'Active\' FOR UPDATE',[input.category_id]);
          if(!cat.rows.length) throw new HttpError('Choose an active category.');
          if(input.end_date < new Date().toISOString().slice(0,10)) throw new HttpError('The end date must be today or later.');
          const params=[input.title,input.description,input.goal,input.category_id,input.end_date,input.location,input.image];
          if(body.id){
            requireId();
            const result=await q(`UPDATE uf_campaigns SET title=$1,description=$2,goal=$3,category_id=$4,end_date=$5,location=$6,image=$7 WHERE id=$8 AND owner_id=$9 RETURNING id`,[...params,id,user.id]);
            if(!result.rows.length) throw new HttpError('Campaign not found.',404);
          } else await q(`INSERT INTO uf_campaigns(title,description,goal,category_id,end_date,location,image,owner_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[...params,user.id]);
        }); break;
      }
      case 'campaign-status': {
        allow('fundraiser');requireId();
        if(!['Active','Disabled','Completed'].includes(body.status)) throw new HttpError('Invalid status.');
        const result=await database.query("UPDATE uf_campaigns SET status=$1, completed_at=CASE WHEN $1='Completed' THEN COALESCE(completed_at,NOW()) ELSE NULL END WHERE id=$2 AND owner_id=$3 RETURNING id",[body.status,id,user.id]);
        if(!result.rows.length) throw new HttpError('Campaign not found.',404);break;
      }
      case 'favorite': {
        allow('donee');requireId();
        await database.transaction(async q=>{
          const campaign=await q('SELECT id,status FROM uf_campaigns WHERE id=$1 FOR UPDATE',[id]);
          if(!campaign.rows.length) throw new HttpError('Campaign not found.',404);
          if(body.saved===false) await q('DELETE FROM uf_favorites WHERE user_id=$1 AND campaign_id=$2',[user.id,id]);
          else {
            if(campaign.rows[0].status!=='Active') throw new HttpError('This campaign is no longer active.');
            await q('INSERT INTO uf_favorites(user_id,campaign_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[user.id,id]);
          }
        });break;
      }
      case 'view': {
        requireId();
        await database.query(`UPDATE uf_campaigns SET views=views+1 WHERE id=$1 AND (status='Active' OR owner_id=$2 OR EXISTS(SELECT 1 FROM uf_favorites WHERE campaign_id=$1 AND user_id=$2))`,[id,user.id]);break;
      }
      case 'donate': {
        allow('donee');
        const input=donationInput.parse(body);
        await database.transaction(async q=>{
          const campaign=await q(`SELECT c.id FROM uf_campaigns c JOIN uf_categories cat ON cat.id=c.category_id WHERE c.id=$1 AND c.status='Active' AND c.end_date>=CURRENT_DATE AND cat.status='Active' FOR UPDATE OF c`,[input.campaign_id]);
          if(!campaign.rows.length)throw new HttpError('This campaign is no longer accepting contributions.');
          await q('INSERT INTO uf_donations(user_id,campaign_id,amount) VALUES($1,$2,$3)',[user.id,input.campaign_id,input.amount]);
          await q('UPDATE uf_campaigns SET raised=raised+$1 WHERE id=$2',[input.amount,input.campaign_id]);
        });break;
      }
      case 'category': {
        allow('platform_manager');const input=categoryInput.parse(body);
        if(body.id){requireId();const r=await database.query('UPDATE uf_categories SET name=$1,description=$2 WHERE id=$3 RETURNING id',[input.name,input.description,id]);if(!r.rows.length)throw new HttpError('Category not found.',404);}
        else await database.query('INSERT INTO uf_categories(name,description) VALUES($1,$2)',[input.name,input.description]);break;
      }
      case 'category-status': {
        allow('platform_manager');requireId();
        if(!['Active','Suspended'].includes(body.status))throw new HttpError('Invalid status.');
        const r=await database.query('UPDATE uf_categories SET status=$1 WHERE id=$2 RETURNING id',[body.status,id]);if(!r.rows.length)throw new HttpError('Category not found.',404);break;
      }
      case 'user': {
        allow('user_admin');const input=userInput.parse(body);
        if(id===user.id&&input.role!=='user_admin')throw new HttpError('You cannot remove your own administrator access.');
        const params=[input.name,input.email,input.role,input.phone,input.address,input.permission];
        if(body.id){requireId();const r=await database.query('UPDATE uf_users SET name=$1,email=$2,role=$3,phone=$4,address=$5,permission=$6 WHERE id=$7 RETURNING id',[...params,id]);if(!r.rows.length)throw new HttpError('Account not found.',404);}
        else await database.query('INSERT INTO uf_users(name,email,role,phone,address,permission) VALUES($1,$2,$3,$4,$5,$6)',params);break;
      }
      case 'user-status': {
        allow('user_admin');requireId();
        if(id===user.id)throw new HttpError('You cannot suspend your own account.');
        if(!['Active','Suspended'].includes(body.status))throw new HttpError('Invalid status.');
        const r=await database.query('UPDATE uf_users SET status=$1 WHERE id=$2 RETURNING id',[body.status,id]);if(!r.rows.length)throw new HttpError('Account not found.',404);break;
      }
      default:throw new HttpError('Unknown action.');
    }
    return NextResponse.json({ok:true});
  } catch(error) {
    if(error instanceof ZodError)return NextResponse.json({error:error.issues[0].message},{status:400});
    if(error instanceof HttpError)return NextResponse.json({error:error.message},{status:error.status});
    if((error as {code?:string}).code==='23505')return NextResponse.json({error:'A record with that email or name already exists.'},{status:409});
    console.error(error);return NextResponse.json({error:'Unable to save. Please try again.'},{status:500});
  }
}
