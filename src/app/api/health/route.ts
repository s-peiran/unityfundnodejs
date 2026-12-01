import { NextResponse } from 'next/server';
import { getBasePath } from '@/lib/app-path';
import { getAppName } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const app = getAppName();
  const basePath = getBasePath() || '/';
  try {
    await (await db()).query('SELECT 1');
    return NextResponse.json({ status: 'ok', app, basePath });
  } catch {
    return NextResponse.json({ status: 'unavailable', app, basePath }, { status: 503 });
  }
}
