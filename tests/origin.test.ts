import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appBase, appUrl, publicOrigin } from '../src/lib/origin';

function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('standalone origin uses the public host instead of the bind address in dev/demo', () => {
  withEnv(
    {
      APP_PUBLIC_ORIGIN: undefined,
      APP_PUBLIC_URL: undefined,
      APP_BASE_URL: undefined,
      NEXT_PUBLIC_BASE_PATH: undefined,
      APP_BASE_PATH: undefined,
      DEMO_MODE: 'true',
    },
    () => {
      const req = new Request('http://0.0.0.0:3001/api/actions', {
        headers: { host: 'localhost:3001' },
      });
      assert.equal(publicOrigin(req), 'http://localhost:3001');
      assert.equal(appBase(req), 'http://localhost:3001');
      assert.equal(appUrl(req, '/login').toString(), 'http://localhost:3001/login');
    },
  );
});

test('configured production origin takes precedence over client headers and preserves basePath', () => {
  withEnv(
    {
      APP_PUBLIC_ORIGIN: undefined,
      APP_PUBLIC_URL: undefined,
      APP_BASE_URL: 'https://apps.npd.ngine.htd.gov.sg/unityfund-nodejs',
      NEXT_PUBLIC_BASE_PATH: '/unityfund-nodejs',
    },
    () => {
      const req = new Request('http://0.0.0.0:3000/unityfund-nodejs/api/actions', {
        headers: { host: 'attacker.example' },
      });
      assert.equal(publicOrigin(req), 'https://apps.npd.ngine.htd.gov.sg');
      assert.equal(appBase(req), 'https://apps.npd.ngine.htd.gov.sg/unityfund-nodejs');
      assert.equal(
        appUrl(req, '/').toString(),
        'https://apps.npd.ngine.htd.gov.sg/unityfund-nodejs',
      );
      assert.equal(
        appUrl(req, '/api/auth/callback').toString(),
        'https://apps.npd.ngine.htd.gov.sg/unityfund-nodejs/api/auth/callback',
      );
      assert.equal(
        appUrl(req, '/login?error=1').toString(),
        'https://apps.npd.ngine.htd.gov.sg/unityfund-nodejs/login?error=1',
      );
    },
  );
});

test('APP_PUBLIC_ORIGIN combines cleanly with NEXT_PUBLIC_BASE_PATH', () => {
  withEnv(
    {
      APP_PUBLIC_ORIGIN: 'https://apps.npd.ngine.htd.gov.sg',
      APP_PUBLIC_URL: undefined,
      APP_BASE_URL: undefined,
      NEXT_PUBLIC_BASE_PATH: '/sample-app',
    },
    () => {
      const req = new Request('http://0.0.0.0:3000/sample-app/api/auth/login', {
        headers: { host: 'attacker.example' },
      });
      assert.equal(publicOrigin(req), 'https://apps.npd.ngine.htd.gov.sg');
      assert.equal(
        appUrl(req, '/api/auth/callback').toString(),
        'https://apps.npd.ngine.htd.gov.sg/sample-app/api/auth/callback',
      );
    },
  );
});

test('non-demo production rejects unvalidated Host headers when trusted origin is missing', () => {
  withEnv(
    {
      NODE_ENV: 'production',
      DEMO_MODE: 'false',
      APP_PUBLIC_ORIGIN: undefined,
      APP_PUBLIC_URL: undefined,
      APP_BASE_URL: undefined,
      NEXT_PUBLIC_BASE_PATH: '/sample-app',
    },
    () => {
      const req = new Request('http://0.0.0.0:3000/sample-app/api/auth/login', {
        headers: { host: 'attacker.example' },
      });
      assert.throws(() => publicOrigin(req), /APP_PUBLIC_ORIGIN or APP_BASE_URL is required/);
    },
  );
});
