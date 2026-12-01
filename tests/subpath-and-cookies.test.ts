import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, mkdtempSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { appPath } from '../src/lib/app-path';
import {
  clearCookieOptions,
  cookieOptions,
  oidcCookieName,
  sessionCookieName,
} from '../src/lib/auth';

mkdirSync('.data', { recursive: true });
process.env.DEMO_MODE = 'true';
process.env.DATABASE_URL = '';
process.env.PGLITE_DATA_DIR ||= mkdtempSync('.data/test-health-');

function withEnv(overrides: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  const restore = () => {
    for (const key of Object.keys(overrides)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
  try {
    const res = fn();
    if (res instanceof Promise) return res.finally(restore);
    restore();
  } catch (err) {
    restore();
    throw err;
  }
}

test('appPath prefixes root-relative paths and guards against double prefixing or invalid base paths', () => {
  withEnv({ NEXT_PUBLIC_BASE_PATH: '/sample-app', APP_BASE_PATH: undefined }, () => {
    assert.equal(appPath('/api/data'), '/sample-app/api/data');
    assert.equal(appPath('/campaign-placeholder.svg'), '/sample-app/campaign-placeholder.svg');
    assert.throws(() => appPath('/sample-app/api/data'), /Pass an unprefixed path/);
    assert.throws(() => appPath('api/data' as `/${string}`), /must start with "\/"/);
  });

  withEnv({ NEXT_PUBLIC_BASE_PATH: '/Bad_Path', APP_BASE_PATH: undefined }, () => {
    assert.throws(() => appPath('/api/data'), /Invalid application base path/);
  });
});

test('session and OIDC cookies follow __Secure- naming and APP_BASE_PATH scoping without Domain', () => {
  withEnv(
    {
      APP_NAME: undefined,
      NEXT_PUBLIC_BASE_PATH: '/sample-app',
      APP_PUBLIC_ORIGIN: 'https://apps.npd.ngine.htd.gov.sg',
    },
    () => {
      assert.equal(sessionCookieName(), '__Secure-sample-app-session');
      assert.equal(oidcCookieName(), '__Secure-sample-app-oidc');
      assert.equal(sessionCookieName().startsWith('__Host-'), false);

      const opts = cookieOptions();
      assert.equal(opts.httpOnly, true);
      assert.equal(opts.secure, true);
      assert.equal(opts.sameSite, 'lax');
      assert.equal(opts.path, '/sample-app');
      assert.equal('domain' in opts, false);

      const res = NextResponse.json({ ok: true });
      res.cookies.set(sessionCookieName(), '', clearCookieOptions());
      const header = res.headers.getSetCookie()[0];
      assert.match(header, /^__Secure-sample-app-session=;/);
      assert.match(header, /Path=\/sample-app/i);
      assert.match(header, /Max-Age=0/i);
      assert.match(header, /;\s*Secure/i);
      assert.match(header, /;\s*HttpOnly/i);
    },
  );
});

test('health endpoint returns status, app, and basePath without leaking sensitive details', async () => {
  const { GET } = await import('../src/app/api/health/route');
  await withEnv(
    {
      APP_NAME: 'sample-app',
      NEXT_PUBLIC_BASE_PATH: '/sample-app',
    },
    async () => {
      const response = await GET();
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.deepEqual(payload, {
        status: 'ok',
        app: 'sample-app',
        basePath: '/sample-app',
      });
    },
  );
});

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectFiles(full));
    else if (/\.(ts|tsx|css)$/.test(full)) out.push(full);
  }
  return out;
}

test('static checks confirm no escaped root-relative browser URLs or external air-gap downloads in src/', () => {
  for (const file of collectFiles('src')) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /fonts\.googleapis\.com/, `External Google Fonts in ${file}`);
    assert.doesNotMatch(text, /images\.unsplash\.com/, `External Unsplash asset in ${file}`);
    assert.doesNotMatch(text, /history\.pushState/, `Raw pushState in ${file}`);
    assert.doesNotMatch(text, /navigator\.serviceWorker/, `Service worker in ${file}`);
    assert.doesNotMatch(text, /\b(localStorage|sessionStorage)\b/, `Shared browser storage in ${file}`);
    assert.doesNotMatch(text, /\bfetch\(\s*['"`]\//, `Unprefixed fetch() in ${file}`);
    assert.doesNotMatch(text, /<form[^>]*\baction=\s*['"]\//, `Unprefixed <form action> in ${file}`);
    assert.doesNotMatch(text, /<a\b[^>]*\bhref=\s*['"]\//, `Unprefixed <a href> in ${file}`);
    assert.doesNotMatch(text, /<img\b[^>]*\bsrc=\s*['"]\//, `Unprefixed <img src> in ${file}`);
  }
});
