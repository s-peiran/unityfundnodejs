import * as oidc from 'openid-client';
import { cookies } from 'next/headers';
import { NextRequest,NextResponse } from 'next/server';
import { sign,verify,cookieOptions } from '@/lib/auth';
import { db, isDemo } from '@/lib/db';
import { appOrigin } from '@/lib/origin';
async function config(){
  if(!process.env.AUTH0_DOMAIN||!process.env.AUTH0_CLIENT_ID||!process.env.AUTH0_CLIENT_SECRET)throw new Error('Auth0 is not configured.');
  return oidc.discovery(new URL(`https://${process.env.AUTH0_DOMAIN}`),process.env.AUTH0_CLIENT_ID,process.env.AUTH0_CLIENT_SECRET);
}
export async function GET(request:NextRequest,{params}:{params:Promise<{action:string}>}) {
  const {action}=await params;
  const base=appOrigin(request);
  try {
    if(action==='demo'){
      if(!isDemo())return NextResponse.json({error:'Not found'},{status:404});
      const result=await (await db()).query("SELECT id FROM uf_users WHERE role='fundraiser' AND status='Active' ORDER BY id LIMIT 1");
      if(!result.rows.length)throw new Error('No active demo fundraiser account.');
      const response=NextResponse.redirect(new URL('/',base));
      response.cookies.set('uf_session',await sign({id:result.rows[0].id}),cookieOptions());return response;
    }
    if(action==='login'){
      const configuration=await config();
      const verifier=oidc.randomPKCECodeVerifier();const state=oidc.randomState();const nonce=oidc.randomNonce();
      const url=oidc.buildAuthorizationUrl(configuration,{redirect_uri:`${base}/api/auth/callback`,scope:'openid profile email',code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce});
      const response=NextResponse.redirect(url);
      response.cookies.set('uf_oidc',await sign({verifier,state,nonce},'10m'),{...cookieOptions(),maxAge:600});return response;
    }
    if(action==='callback'){
      const token=(await cookies()).get('uf_oidc')?.value;
      if(!token)throw new Error('Login expired. Please try again.');
      const flow=await verify(token);
      const callback=new URL(request.url);const canonical=new URL(base);callback.host=canonical.host;callback.protocol=canonical.protocol;
      const tokens=await oidc.authorizationCodeGrant(await config(),callback,{pkceCodeVerifier:String(flow.verifier),expectedState:String(flow.state),expectedNonce:String(flow.nonce),idTokenExpected:true});
      const claims=tokens.claims();
      if(!claims?.sub||!claims.email||claims.email_verified!==true)throw new Error('A verified email is required.');
      const database=await db();
      // Bind an administrator-provisioned account once; never fall back to another user's ID.
      const result=await database.query(`UPDATE uf_users SET subject=$1 WHERE email=$2 AND status='Active' AND (subject IS NULL OR subject=$1) RETURNING id`,[claims.sub,claims.email]);
      if(!result.rows.length)throw new Error('Ask your administrator to provision your account.');
      const response=NextResponse.redirect(new URL('/',base));
      response.cookies.set('uf_session',await sign({id:result.rows[0].id}),cookieOptions());response.cookies.delete('uf_oidc');return response;
    }
    return NextResponse.json({error:'Not found'},{status:404});
  } catch(error){console.error(error);return NextResponse.redirect(new URL('/login?error=1',base));}
}
export async function POST(request:NextRequest,{params}:{params:Promise<{action:string}>}) {
  const base=appOrigin(request);
  if(request.headers.get('origin')!==new URL(base).origin)return NextResponse.json({error:'Forbidden'},{status:403});
  if((await params).action!=='logout')return NextResponse.json({error:'Not found'},{status:404});
  const response=NextResponse.redirect(new URL('/login',base),303);response.cookies.delete('uf_session');return response;
}
