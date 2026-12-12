import { lineDiagnostics } from '../src/worker/line-diagnostics';
import './helpers/webcrypto';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import app from '../src/worker/index';
import { Store } from '../src/worker/storage';
import { legacyServer, memoryStorage } from './helpers/storage';

const prefix = 'https://hidden.test/lines/hidden-suffix/emby/';
const until = new Date(Date.now() + 7200000).toISOString();
const id = 'a'.repeat(32);
const headers = {
  'X-Emby-Authorization': 'Emby Client="hidden-client", DeviceId="hidden-device", Token="hidden-token"',
  'User-Agent': 'hidden-agent',
  'X-Emby-Language': 'hidden-language',
  Cookie: 'hidden-admin',
};

async function fixture(t: TestContext) {
  const { env } = memoryStorage();
  await new Store(env).saveServers([{ ...legacyServer, lineSuffix: 'hidden-suffix' }]);
  const logs = t.mock.method(console, 'log', () => {});
  const run = (path: string, init?: RequestInit, expiry = until) =>
    app.fetch(new Request(prefix + path, init), { ...env, LINE_DIAGNOSTICS_UNTIL: expiry });
  const events = () =>
    logs.mock.calls.map((call) => {
      const raw = JSON.stringify(call.arguments);
      for (const secret of ['hidden', id, 'media.example.com', 'demo', 'https://', '%2F'])
        assert.ok(!raw.includes(secret));
      return JSON.parse(call.arguments[0]);
    });
  return { env, run, events };
}

test('player diagnostics default off, expire and exclude admin requests', async (t) => {
  const { run, events, env } = await fixture(t);
  for (const expiry of ['', 'invalid', '2000-01-01T00:00:00Z'])
    await run('Users/Me', { method: 'OPTIONS' }, expiry);
  await app.fetch(new Request(prefix + 'Items', { method: 'OPTIONS' }), env);
  await app.fetch(new Request('https://hidden.test/admin'), { ...env, LINE_DIAGNOSTICS_UNTIL: until });
  assert.deepEqual(events(), []);
});

test('a single trace covers login, authenticated library requests, local lines and unmatched paths without values', async (t) => {
  const { run, events } = await fixture(t);
  const result = {
    AccessToken: 'hidden-token',
    User: { Id: id },
    ServerId: 'hidden-server',
    SessionInfo: { DeviceId: 'hidden-device' },
  };
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL) => {
    if (url.pathname.endsWith('/AuthenticateByName'))
      return Response.json(result, { headers: { 'X-Emby-Token': 'hidden-token' } });
    return Response.json({ Items: [] });
  });
  const auth = await run('Users/AuthenticateByName', {
    method: 'POST',
    headers: { ...headers, 'X-Emby-Authorization': 'Emby DeviceId="hidden-device", Token=""' },
    body: JSON.stringify({ Username: 'hidden-user', Pw: 'hidden-secret' }),
  });
  assert.deepEqual(await auth.json(), result);
  await run('Users/' + id + '/Views?ParentId=hidden-parent', { headers });
  await run('System/Ext/ServerDomains?api_key=hidden-token');
  await run('Items/hidden-id/Images/Logo?hidden-key=hidden-value', { headers });
  assert.equal(fetch.mock.callCount(), 2);
  const [login, views, lines, unknown] = events();
  assert.equal(login.status, 200);
  assert.equal(login.incoming.token, false);
  assert.equal(login.forwarded.deviceId, true);
  assert.deepEqual(login.login, { username: true, passwordField: true });
  assert.deepEqual(login.result, { accessToken: true, userId: true, serverId: true, sessionInfo: true });
  assert.equal(login.attempts[0].tokenHeader, true);
  assert.equal(views.operation, 'users/*/views');
  assert.equal(views.incoming.tokenAuth, true);
  assert.equal(views.forwarded.token, true);
  assert.deepEqual(views.incoming, views.forwarded);
  assert.equal(lines.incoming.tokenQuery, true);
  assert.equal(lines.lines, 1);
  assert.equal(lines.stage, 'local-lines');
  assert.equal(lines.forwarded, undefined);
  assert.equal(unknown.operation, 'items/*/images/logo');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.stage, 'routing');
});

test('distinguishes 200 without a token, alternate auth carriers, fallback and local failures', async (t) => {
  const { run, events, env } = await fixture(t);
  await new Store(env).saveServers([
    {
      ...legacyServer,
      lineSuffix: 'hidden-suffix',
      config: { type: 'emby', primary: { url: 'https://media.example.com' } },
    },
  ]);
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    if (url.pathname.startsWith('/emby/')) return new Response(null, { status: 404 });
    return Response.json({});
  });
  await run('Users/AuthenticateByName?X-Emby-Device-Id=hidden-dev&other=hidden', {
    method: 'POST',
    body: '{"username":"hidden"}',
  });
  await run('Users/Me', { headers: { 'X-MediaBrowser-Token': 'hidden-token' } });
  await run('Users/Me?X-Emby-Authorization=Emby%20Token%3D%22hidden%22');
  await run('Users/Me', { headers: { Authorization: 'Bearer hidden-token' } });
  await run('Users/Me', { headers: { 'X-MediaBrowser-Authorization': 'Emby Token="hidden-token"' } });
  await run('Users/AuthenticateByName', { method: 'POST', body: '{invalid' });
  await run('Users/Me', { method: 'TRACELESS' });
  env.PUBLIC_LIMITER.limit = async () => ({ success: false });
  await run('Items');
  const [a, b, c, d, e, f, g, h] = events();
  assert.equal(a.result.accessToken, false);
  assert.equal(a.status, 200);
  assert.equal(a.incoming.queryCount, 2);
  assert.equal(a.forwarded.queryCount, 1);
  assert.equal(a.forwarded.deviceId, true);
  assert.deepEqual(
    a.attempts.map((item: { status: number }) => item.status),
    [404, 200],
  );
  assert.equal(b.forwarded.tokenHeader, true);
  assert.equal(c.forwarded.tokenAuth, true);
  assert.equal(d.forwarded.tokenAuth, true);
  assert.equal(e.incoming.token, true);
  assert.equal(e.forwarded.token, false);
  assert.equal(f.stage, 'validate');
  assert.equal(g.method, 'other');
  assert.equal(h.stage, 'rate-limit');
});

test('ping diagnostics distinguish local success from upstream responses', async (t) => {
  const { run, events } = await fixture(t);
  await run('System/Ping', { method: 'POST' });
  const [ping] = events();
  assert.equal(ping.stage, 'local-ping');
  assert.equal(ping.status, 200);
  assert.deepEqual(ping.attempts, []);
  assert.equal(ping.forwarded, undefined);
});

test('diagnostics recognize missing prefixes, hide known words in identifiers and ignore quoted device names', async (t) => {
  const { env, events } = await fixture(t);
  for (const path of [
    'Users/Library/Views',
    'Shows/NextUp',
    'DisplayPreferences/Users',
    'Library/VirtualFolders',
    'emby/hidden-route',
    'lines/hidden-suffix/hidden-route',
  ]) {
    await app.fetch(
      new Request('https://hidden.test/' + path, {
        headers: { 'X-Emby-Authorization': 'Emby Device="Living Room Bearer TV, Token=hidden", Token=""' },
      }),
      { ...env, LINE_DIAGNOSTICS_UNTIL: until },
    );
  }
  assert.deepEqual(
    events().map((e) => e.operation),
    ['users/*/views', 'shows/nextup', 'displaypreferences/*', 'library/virtualfolders', 'other', 'other'],
  );
  assert.ok(events().every((e) => !e.incoming.token));
  assert.deepEqual(
    events().map((e) => e.entry),
    [false, false, false, false, false, true],
  );
});

test('each primary attempt has an independent clock and pending responses respect expiry', (t) => {
  const request = new Request(prefix + 'Items');
  const logs = t.mock.method(console, 'log', () => {});
  const start = Date.parse('2030-01-01T00:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  for (const when of ['2099', '2099-02-29T00:00:00Z', '2030-01-01T00:00:05', '2099-13-01T00:00:00Z'])
    assert.equal(lineDiagnostics(request, when), undefined);
  const diagnostic = lineDiagnostics(request, '2030-01-01T00:00:01Z')!;
  for (const ms of [50, 30]) {
    diagnostic.send(request.headers, new URLSearchParams());
    t.mock.timers.tick(ms);
    diagnostic.receive(new Response(null, { headers: { 'Content-Type': 'application/json-patch+json' } }));
  }
  diagnostic.finish(502);
  const summary = JSON.parse(logs.mock.calls[0].arguments[0]);
  assert.deepEqual(
    summary.attempts.map((v: { ms: number; json: boolean }) => [v.ms, v.json]),
    [
      [50, false],
      [30, false],
    ],
  );
  t.mock.timers.tick(1000);
  diagnostic.finish(502);
  assert.equal(logs.mock.callCount(), 1);
});
