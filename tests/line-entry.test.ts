import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/webcrypto';
import app from '../src/worker/index';
import { Store } from '../src/worker/storage';
import { discoverEmbyLines } from '../src/worker/emby-lines';
import { legacyServer, memoryStorage } from './helpers/storage';
import { validateLineSuffix } from '../src/shared/lines';
import { PLAYERS, lineEntryConfig, playerLink } from '../src/shared/players';

const origin = 'https://libra.test';
const server = {
  ...legacyServer,
  lineSuffix: 'living_room-1',
  config: {
    ...legacyServer.config,
    note: 'private',
    primary: { url: 'https://media.example.com/base' },
    alternates: [{ url: 'http://10.0.0.1', name: '家中直连' }, { url: 'https://backup.example.com' }],
  },
};
const expected = [
  { name: '主线路', ...server.config.primary },
  server.config.alternates[0],
  { ...server.config.alternates[1], name: '备用线路 2' },
];
const entry = origin + '/lines/living_room-1';
async function fixture() {
  const memory = memoryStorage();
  const store = new Store(memory.env);
  await store.saveServers([legacyServer, server]);
  const request = (path: string, init?: RequestInit) =>
    app.fetch(new Request(entry + path, init), memory.env);
  return { ...memory, store, request };
}

test('suffixes are single path segments, canonical, and separate from admin routes', () => {
  assert.equal(validateLineSuffix(' Admin '), 'admin');
  assert.equal(validateLineSuffix('a'.repeat(64)), 'a'.repeat(64));
  for (const input of [
    null,
    1,
    '',
    'a'.repeat(65),
    '_test',
    './',
    '..',
    'host/emby',
    'a%2fb',
    'a?',
    'b#',
    'x y',
    'a\\b',
    '线路',
  ])
    assert.throws(() => validateLineSuffix(input));
});
test('the player picker places Rodel Player immediately before Hills', () => {
  const hills = PLAYERS.findIndex((player) => player.id === 'hills');
  assert.equal(PLAYERS[hills - 1]?.id, 'rodelplayer');
});
test('only the entry URL is imported, with the existing credentials and no playback endpoints', () => {
  const config = lineEntryConfig(server, origin);
  assert.equal(lineEntryConfig(legacyServer, origin).primary.url, origin + '/lines/' + legacyServer.id);
  assert.equal(config.primary.url, entry);
  assert.ok(!('alternates' in config));
  const url = new URL(playerLink('libra', config, 'lines').url);
  const decoded = JSON.parse(Buffer.from(url.searchParams.get('data')!, 'base64url').toString());
  assert.deepEqual(decoded, config);
  assert.deepEqual(decoded.credentials, server.config.credentials);
  const params = new URL(playerLink('senplayer', config, 'lines').url).searchParams;
  assert.equal(params.get('address'), entry);
  assert.ok(!params.has('address1'));
  for (const player of ['rex', 'eplayerx'] as const) {
    assert.equal(playerLink(player, config, 'lines').url, '');
  }
  for (const [player, address] of [
    ['hills', { host: 'libra.test/lines/living_room-1' }],
    ['rodelplayer', { host: 'libra.test', path: 'lines/living_room-1' }],
  ] as const) {
    const link = new URL(playerLink(player, config, 'lines').url);
    assert.equal(link.protocol, `${player}:`);
    assert.equal(link.host, 'import');
    assert.deepEqual(Object.fromEntries(link.searchParams), {
      type: 'emby',
      ...config.credentials,
      scheme: 'https',
      ...address,
      port: '443',
      title: config.name,
    });
  }
  assert.equal(PLAYERS.find((p) => p.id === 'rodelplayer')?.lineSupport, 'supported');
  const direct = new URL(playerLink('eplayerx', server.config).url);
  assert.equal(direct.searchParams.get('backupHref'), 'http://10.0.0.1;家中直连,https://backup.example.com;');
});
test('the existing discovery client can login, read local lines and logout against a server without the extension', async (t) => {
  const { env } = await fixture();
  const calls: string[] = [];
  const player = { url: entry, username: 'player', password: ' P &中文 ' };
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    const u = new URL(req.url);
    if (u.origin === origin) return app.fetch(req, env);
    calls.push(u.pathname);
    assert.equal(u.origin, 'https://media.example.com');
    assert.equal(req.redirect, 'manual');
    assert.match(req.headers.get('X-Emby-Authorization')!, /LibraManager/);
    if (u.pathname.endsWith('/AuthenticateByName')) {
      assert.deepEqual(await req.json(), { Username: player.username, Pw: player.password });
      return Response.json({ AccessToken: 'from-real-server' });
    }
    assert.equal(req.headers.get('X-Emby-Token'), 'from-real-server');
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(await discoverEmbyLines(player, 'test-device'), { lines: expected, skipped: 0 });
  assert.deepEqual(calls, ['/base/emby/Users/AuthenticateByName', '/base/emby/Sessions/Logout']);
});
test('clearing saved alternates leaves only the primary even for a logged-in player', async (t) => {
  const { store, request } = await fixture();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: expected }));
  const read = async () =>
    (await request('/emby/System/Ext/ServerDomains', { headers: { 'X-Emby-Token': 'player' } })).json();
  assert.deepEqual(await read(), { ok: true, data: expected });
  await store.saveServers([{ ...server, config: { ...server.config, alternates: [] } }]);
  assert.deepEqual(await read(), { ok: true, data: [expected[0]] });
  assert.equal(fetch.mock.callCount(), 0);
});
test('ping checks only the enabled entry for GET, HEAD and POST, without reading credentials or contacting Emby', async (t) => {
  const { request, store, env } = await fixture();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected upstream ping');
  });
  for (const method of ['GET', 'HEAD', 'POST']) {
    for (const path of ['/emby/System/Ping', '/System/Ping', '/EMBY/system/ping/?x=1']) {
      const response = await request(path, { method, body: method === 'POST' ? 'not-json' : undefined });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), '');
      assert.match(response.headers.get('Cache-Control')!, /no-store/);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    }
  }
  assert.equal((await request('/System/Ping', { method: 'OPTIONS' })).status, 204);
  assert.equal((await request('/System/Ping', { method: 'PUT' })).status, 405);
  assert.equal((await request('/System/Info', { method: 'POST' })).status, 405);
  assert.equal((await request('/System/Ping/extra')).status, 404);
  assert.equal((await app.fetch(new Request(origin + '/lines/missing/System/Ping'), env)).status, 404);
  await store.saveServers([{ ...server, enabled: false }]);
  assert.equal((await request('/System/Ping', { method: 'POST' })).status, 404);
  env.PUBLIC_LIMITER.limit = async () => ({ success: false });
  assert.equal((await request('/System/Ping')).status, 429);
  assert.equal(fetch.mock.callCount(), 0);
});

test('domains work offline without leaking credentials or contacting any playback address', async (t) => {
  const { request, reads, values, env } = await fixture();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected request');
  });
  const path = '/System/Ext/ServerDomains';
  values.set('sub:old', 'broken');
  for (const variant of [path, '/emby' + path, '/EMBY' + path.toLowerCase() + '/?api_key=private']) {
    const response = await request(variant);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, data: expected });
  }
  for (const method of ['HEAD', 'OPTIONS']) {
    const response = await request(path, { method });
    assert.equal(response.status, method === 'HEAD' ? 200 : 204);
    assert.equal(await response.text(), '');
    assert.match(response.headers.get('Access-Control-Allow-Headers')!, /X-Emby-Token/);
  }
  assert.equal((await request(path, { method: 'POST' })).status, 405);
  assert.equal((await request('/Users/AuthenticateByName')).status, 405);
  const single = await app.fetch(new Request(origin + '/lines/' + legacyServer.id + path), env);
  assert.deepEqual(await single.json(), {
    ok: true,
    data: [{ name: '主线路', ...legacyServer.config.primary }],
  });
  const before = reads.length;
  for (const invalid of [
    '',
    '/',
    '/emby/Videos/1/stream',
    '/Items/1/PlaybackInfo',
    '/api/dashboard',
    '/System/Info/extra',
    '/emby/Users/invalid',
    '/emby/emby' + path,
  ])
    assert.equal((await request(invalid)).status, 404);
  assert.equal((await app.fetch(new Request(origin + '/OldFeed123'), env)).status, 404);
  assert.equal(reads.length, before);
  assert.equal(fetch.mock.callCount(), 0);
  env.PUBLIC_LIMITER.limit = async () => ({ success: false });
  assert.equal((await request(path)).status, 429);
});
test('player connection requests preserve only Emby headers, fall back under the same base, and never forward admin cookies', async (t) => {
  const { request } = await fixture();
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    calls.push(req.url);
    assert.equal(req.headers.get('cookie'), null);
    assert.equal(req.headers.get('X-Libra-Request'), null);
    assert.equal(req.headers.get('Authorization'), 'Emby test');
    assert.equal(req.headers.get('X-Emby-Token'), 'player-token');
    if (req.url.includes('/base/emby/')) return new Response('', { status: 405 });
    return Response.json({ Id: 'same-server' }, { headers: { 'Set-Cookie': 'unsafe=1' } });
  });
  for (const op of ['System/Info/Public', 'System/Info', 'Users/Me', 'Users/' + 'a'.repeat(32)]) {
    const response = await request('/emby/' + op + '?api_key=test&other=omit', {
      headers: {
        Cookie: 'admin=private',
        'X-Libra-Request': '1',
        Authorization: 'Emby test',
        'X-Emby-Token': 'player-token',
      },
    });
    assert.deepEqual(await response.json(), { Id: 'same-server' });
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.deepEqual(
      calls.splice(0),
      ['/base/emby/', '/base/'].map((prefix) => 'https://media.example.com' + prefix + op + '?api_key=test'),
    );
  }
});
test('player login, library startup and local line discovery use the same client identity', async (t) => {
  const { request } = await fixture();
  const id = 'a'.repeat(32);
  const device = {
    'User-Agent': 'RodelTest/1',
    'X-Emby-Language': 'zh-CN',
    'Accept-Language': 'zh-CN,en',
    'X-Emby-Device-Id': 'test-device',
    'X-Emby-Authorization': 'Emby Client="RodelTest", DeviceId="test-device"',
  };
  const session = { ...device, 'X-Emby-Authorization': device['X-Emby-Authorization'] + ', Token="player"' };
  const login = { Username: 'player', Pw: 'from-client' };
  const query = `?UserId=${id}&ParentId=123&Fields=Path%2COverview&Fields=Genres&SearchTerm=A%20B%2BC&Limit=20`;
  const calls: string[] = [];
  const payload = '{"Items":[{"RunTimeTicks":638900000000000001,"Overview":"' + 'x'.repeat(525000) + '"}]}';
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    calls.push(req.url);
    assert.equal(req.redirect, 'manual');
    assert.equal(req.headers.get('Cookie'), null);
    assert.equal(req.headers.get('X-Libra-Request'), null);
    for (const [key, value] of Object.entries(req.method === 'POST' ? device : session))
      assert.equal(req.headers.get(key), value);
    if (req.method === 'POST') {
      assert.deepEqual(await req.json(), login);
      return Response.json({ User: { Id: id }, AccessToken: 'player' });
    }
    assert.equal(req.method, 'GET');
    return new Response(payload, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': 'private=1',
        'Cache-Control': 'public',
      },
    });
  });
  const auth = await request('/emby/Users/AuthenticateByName', {
    method: 'POST',
    headers: device,
    body: JSON.stringify(login),
  });
  assert.deepEqual(await auth.json(), { User: { Id: id }, AccessToken: 'player' });
  assert.equal(calls.shift(), 'https://media.example.com/base/emby/Users/AuthenticateByName');
  for (const path of [`Users/${id}/Views`, `Users/${id}/Items/Resume`, `Users/${id}/Items`, 'Items']) {
    const response = await request('/emby/' + path + query, {
      headers: { ...session, Cookie: 'admin=private', 'X-Libra-Request': '1' },
    });
    assert.equal(response.status, 200);
    assert.equal(calls.shift(), 'https://media.example.com/base/emby/' + path + query);
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.match(response.headers.get('Cache-Control')!, /no-store/);
    assert.equal((await response.text()) === payload, true);
  }
  const lines = await request('/System/Ext/ServerDomains', { headers: session });
  assert.deepEqual(await lines.json(), { ok: true, data: expected });
  assert.equal(calls.length, 0);
});

test('library startup keeps the configured base, rejects redirects and only returns JSON', async (t) => {
  const { request } = await fixture();
  const path = '/users/12345678-1234-1234-1234-123456789abc/items/resume';
  const calls: string[] = [];
  let status = 200;
  let type = 'application/json';
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    calls.push(url.href);
    if (url.pathname.startsWith('/base/emby/')) return new Response(null, { status: 404 });
    return new Response('{"Items":[]}', {
      status,
      headers: { 'Content-Type': type, Location: 'https://other.example.com/' },
    });
  });
  const response = await request(path + '/?Limit=3');
  assert.deepEqual(await response.json(), { Items: [] });
  assert.deepEqual(
    calls,
    ['/base/emby', '/base'].map((base) => 'https://media.example.com' + base + path + '?Limit=3'),
  );
  t.mock.method(console, 'error', () => {});
  for (const [code, mime, expected] of [
    [401, 'application/json', 401],
    [302, 'text/html', 422],
    [200, 'video/mp4', 502],
    [200, 'text/html', 502],
  ] as const) {
    status = code;
    type = mime;
    const res = await request(path);
    assert.equal(res.status, expected);
    assert.equal(res.headers.get('Location'), null);
  }
});

test('library HEAD releases the body and a streaming GET outlives the connection deadline', async (t) => {
  const { request } = await fixture();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let canceled = 0;
  let signal: AbortSignal;
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    signal = init.signal!;
    const body = new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('{"Items":[]}'));
        stream.close();
      },
      cancel() {
        canceled++;
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  });
  const head = await request('/Items', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal(canceled, 1);
  const result = await request('/Items');
  t.mock.timers.tick(16000);
  assert.equal(signal!.aborted, false);
  assert.deepEqual(await result.json(), { Items: [] });
});

test('latest, counts and individual item reads forward the player session and preserve upstream JSON', async (t) => {
  const { request } = await fixture();
  const user = 'a'.repeat(32);
  const uuid = '12345678-1234-1234-1234-123456789abc';
  const query = `?UserId=${user}&ParentId=23&Fields=Overview%2CPath&Fields=Genres&Limit=5`;
  const auth = 'Emby DeviceId="example-device", Token="example-session"';
  const headers = { 'X-Emby-Authorization': auth, 'User-Agent': 'Example', Cookie: 'private=1' };
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    const req = new Request(url, init);
    calls.push(req.url);
    assert.equal(req.method, 'GET');
    assert.equal(req.headers.get('X-Emby-Authorization'), auth);
    assert.equal(req.headers.get('User-Agent'), 'Example');
    assert.equal(req.headers.get('Cookie'), null);
    assert.equal(req.redirect, 'manual');
    if (/\/latest$/i.test(url.pathname)) return Response.json([{ Id: '42' }]);
    if (url.pathname.endsWith('/Counts')) return Response.json({ MovieCount: 3 });
    return Response.json({ Id: url.pathname.split('/').pop() });
  });
  for (const [path, data] of [
    [`Users/${user}/Items/Latest`, [{ Id: '42' }]],
    ['Items/Latest', [{ Id: '42' }]],
    ['Items/Counts', { MovieCount: 3 }],
    [`Users/${user}/Items/42`, { Id: '42' }],
    [`users/${uuid}/items/${user}`, { Id: user }],
    [`Users/${user}/Items/Root`, { Id: 'Root' }],
    [`Items/${uuid}`, { Id: uuid }],
    ['Items/123', { Id: '123' }],
  ] as const) {
    const response = await request('/emby/' + path + query, { headers });
    assert.equal(response.status, 200, path);
    assert.deepEqual(await response.json(), data);
    assert.equal(calls.shift(), 'https://media.example.com/base/emby/' + path + query);
    assert.match(response.headers.get('Cache-Control')!, /no-store/);
    assert.equal((await request('/' + path + '/', { method: 'DELETE' })).status, 405);
  }
  assert.equal(calls.length, 0);
});

test('only library metadata reads reach the primary, never streams, images or writes', async (t) => {
  const { request, env } = await fixture();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const user = '/emby/Users/' + 'b'.repeat(32);
  for (const invalid of [
    '/Users/bad/Views',
    '/Users/abc%2Fid/Items',
    user + '/Items/abc',
    user + '/Items/42%2FDownload',
    user + '/Items/Latest/extra',
    user + '/Items/1/Images/Primary',
    '/Items/Counts/extra',
    '/Items/PlaybackInfo',
    '/Items/42/File',
    '/Items/1/PlaybackInfo',
    user + '/Items/Resume/extra',
    user + '/Items/1/PlaybackInfo',
    '/Items/1/Download',
    '/emby/Videos/1/stream',
    '/emby/Audio/1/stream',
    '/Items/1/Images/Primary',
  ]) {
    assert.equal((await request(invalid)).status, 404, invalid);
  }
  for (const method of ['POST', 'DELETE', 'PUT'])
    assert.equal((await request(user + '/Items', { method })).status, 405);
  const options = await request(user + '/Views', { method: 'OPTIONS' });
  assert.equal(options.status, 204);
  assert.match(options.headers.get('Access-Control-Allow-Headers')!, /X-Emby-Language/);
  assert.equal((await app.fetch(new Request(origin + '/lines/missing/Items'), env)).status, 404);
  env.PUBLIC_LIMITER.limit = async () => ({ success: false });
  assert.equal((await request(user + '/Views')).status, 429);
  assert.equal(fetch.mock.callCount(), 0);
});

test('bad logins, redirects, failures, oversized bodies and private login targets fail closed', async (t) => {
  const { request, store, env } = await fixture();
  const logs = t.mock.method(console, 'error', () => {});
  const login = (body = '{}') => request('/Users/AuthenticateByName', { method: 'POST', body });
  let status = 302;
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (!status) throw new Error('private');
    return new Response('private', { status, headers: { Location: 'https://untrusted.example' } });
  });
  assert.equal((await login('broken')).status, 400);
  assert.equal((await login('[]')).status, 400);
  assert.equal((await login('')).status, 400);
  assert.equal((await request('/Users/AuthenticateByName', { method: 'POST' })).status, 400);
  assert.equal((await login('x'.repeat(16385))).status, 413);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await login()).status, 422);
  assert.equal(fetch.mock.callCount(), 1);
  for (const [code, expectedStatus] of [
    [401, 401],
    [404, 404],
    [200, 502],
    [0, 502],
  ]) {
    status = code;
    const response = await login();
    assert.equal(response.status, expectedStatus);
    assert.ok(!(await response.text()).includes('private'));
  }
  t.mock.timers.enable({ apis: ['setTimeout'] });
  fetch.mock.mockImplementation(async () => {
    t.mock.timers.tick(15000);
    throw new Error('timeout');
  });
  assert.equal((await login()).status, 504);
  assert.ok(!JSON.stringify(logs.mock.calls.map((c) => c.arguments)).includes('private'));
  await store.saveServers([
    { ...server, config: { ...server.config, primary: { url: 'http://127.0.0.1' } } },
  ]);
  assert.equal((await login()).status, 400);
  env.AUTH_LIMITER.limit = async () => ({ success: false });
  assert.equal((await login()).status, 429);
});
test('legacy primary or backup credentials cannot leak through a public line response', async () => {
  const { request, store } = await fixture();
  const sensitive = { url: 'https://media.example.com?api_key=private' };
  for (const config of [
    { ...server.config, primary: sensitive },
    { ...server.config, alternates: [{ url: 'https://user:private@backup.example.com' }] },
  ]) {
    await store.saveServers([{ ...server, config }]);
    const response = await request('/emby/System/Ext/ServerDomains');
    assert.equal(response.status, 400);
    assert.ok(!(await response.text()).includes('private'));
  }
});

test('logout also accepts a successful JSON response', async (t) => {
  const { request } = await fixture();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  assert.equal((await request('/Sessions/Logout', { method: 'POST' })).status, 204);
  assert.equal(fetch.mock.callCount(), 1);
});
