import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { loadData } from '@/lib/data';
export const dynamic = 'force-dynamic';
export async function GET() {
  const user=await currentUser();
  if(!user) return NextResponse.json({error:'Please sign in to continue.'},{status:401});
  return NextResponse.json(await loadData(user),{headers:{'Cache-Control':'no-store'}});
}
