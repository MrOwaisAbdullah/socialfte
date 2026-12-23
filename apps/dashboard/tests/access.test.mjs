// Every API route must refuse a caller who has no session and no secret. Routes are
// found on disk, so a new one is covered without editing this file.
//
// Needs a running dashboard: BASE_URL=http://localhost:3000 npm test
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const API = join(import.meta.dirname, '..', 'app', 'api');

// Open on purpose. Say why when adding one.
const OPEN = new Set([]);

const routes = readdirSync(API, { recursive: true, withFileTypes: true })
  .filter((f) => f.name === 'route.ts')
  .flatMap((f) => {
    const file = join(f.parentPath, f.name);
    const path = '/api/' + relative(API, f.parentPath).split(sep).join('/');
    const url = path.replace(/\[\w+\]/g, '00000000-0000-0000-0000-000000000000');
    const methods = [...readFileSync(file, 'utf8').matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)];
    return methods.map(([, method]) => ({ method, url, name: `${method} ${path}` }));
  });

const call = (route, headers = {}) =>
  fetch(BASE + route.url, {
    method: route.method,
    redirect: 'manual',
    headers: { 'content-type': 'application/json', ...headers },
    body: route.method === 'GET' ? undefined : '{}',
  });

test('routes were found', () => assert.ok(routes.length > 20, `only ${routes.length}`));

for (const route of routes) {
  if (OPEN.has(route.name)) continue;
  test(`refuses strangers: ${route.name}`, async () => {
    assert.equal((await call(route)).status, 401);
    assert.equal((await call(route, { cookie: 'socialfte_session=forged' })).status, 401);
  });
}

test('pages send strangers to login', async () => {
  for (const path of ['/', '/review', '/calendar', '/posts', '/brand', '/brands', '/brands/new', '/facts', '/jobs', '/activity', '/system', '/settings', '/setup']) {
    const res = await fetch(BASE + path, { redirect: 'manual' });
    assert.equal(new URL(res.headers.get('location'), BASE).pathname, '/login', path);
  }
});

test('a signed-in person gets past the check', { skip: !process.env.SESSION_SECRET }, async () => {
  const token = createHmac('sha256', process.env.SESSION_SECRET).update('socialfte-session').digest('hex');
  const res = await fetch(`${BASE}/api/jobs`, { headers: { cookie: `socialfte_session=${token}` } });
  assert.notEqual(res.status, 401);
});

// An agent key opens /api/agent/* and nothing else, so it cannot approve or publish.
for (const route of routes.filter((r) => !r.url.startsWith('/api/agent/') && !OPEN.has(r.name))) {
  test(`refuses an agent key: ${route.name}`, async () => {
    assert.equal((await call(route, { authorization: 'Bearer sfk_not-a-session' })).status, 401);
  });
}
