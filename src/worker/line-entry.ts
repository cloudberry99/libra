import { lineSuffixPattern } from '../shared/lines';
import type { ServerConfig } from '../shared/types';
import { baseURL } from '../shared/validation';
import { embyBases, EmbyDiscoveryError, requirePublicPrimary, responseJSON } from './emby-lines';
import { isJSONResponse, readJSON } from './request';
import type { LineDiagnostics } from './line-diagnostics';

// Match only the few Emby operations needed to connect and switch lines.
// Never concatenate an arbitrary player path onto the configured origin.
const operations = [
  'System/Ext/ServerDomains',
  'System/Ping',
  'System/Info/Public',
  'System/Info',
  'Users/AuthenticateByName',
  'Users/Me',
  'Sessions/Logout',
];
const guid = /^(?:[a-f\d]{32}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i;

// Allow only exact metadata routes. Item subresources such as images,
// downloads and PlaybackInfo must never match the item ID.
function libraryRead(path: string) {
  const user = /^Users\/([^/]+)\/(.+)$/i.exec(path);
  if (user && !guid.test(user[1])) return false;
  const operation = user ? user[2] : path;
  if (user && /^(?:Views|Items\/(?:Resume|Root))$/i.test(operation)) return true;
  if (!user && /^Items\/Counts$/i.test(operation)) return true;
  if (/^Items(?:\/Latest)?$/i.test(operation)) return true;
  const item = /^Items\/([^/]+)$/i.exec(operation);
  return !!item && (/^\d{1,20}$/.test(item[1]) || guid.test(item[1]));
}

export function lineRoute(path: string) {
  const match = /^\/lines\/([^/]+)\/(?:emby\/)?(.+?)\/?$/i.exec(path);
  if (!match || !lineSuffixPattern.test(match[1])) return;
  const [, suffix, raw] = match;
  const library = libraryRead(raw);
  const operation =
    operations.find((item) => item.toLowerCase() === raw.toLowerCase()) ??
    (library || /^Users\/[a-f\d]{32}$/i.test(raw) ? raw : undefined);
  if (!operation) return;
  const login = operation === 'Users/AuthenticateByName';
  return {
    suffix: suffix.toLowerCase(),
    operation,
    ping: operation === 'System/Ping',
    login,
    library,
    method: login || operation === 'Sessions/Logout' ? 'POST' : 'GET',
  };
}

export async function serveLines(
  request: Request,
  route: NonNullable<ReturnType<typeof lineRoute>>,
  config: ServerConfig,
  diagnostic?: LineDiagnostics,
) {
  // Presence of an enabled entry is sufficient. Never probe the playback server.
  if (route.ping) {
    if (diagnostic) diagnostic.stage = 'local-ping';
    return new Response(null, { status: 200 });
  }
  // The per-server URL grants access to addresses, never credentials.
  if (route.operation === 'System/Ext/ServerDomains') {
    diagnostic?.local(1 + (config.alternates?.length ?? 0));
    return Response.json({
      ok: true,
      data: [config.primary, ...(config.alternates ?? [])].map(({ url, name }, index) => ({
        // Older catalog entries may predate the prohibition on inline credentials.
        url: baseURL(url),
        name: name || (index ? `备用线路 ${index}` : '主线路'),
      })),
    });
  }

  // Return the real Emby session so it stays valid on the selected playback line.
  // Only relay player-supplied credentials. Do not use the admin's saved account.
  const primary = baseURL(config.primary.url);
  requirePublicPrimary(primary);
  const headers = new Headers({ Accept: 'application/json' });
  for (const [key, value] of request.headers) {
    if (
      /^(?:user-agent|authorization|accept-language|x-mediabrowser-token|x-emby-(?:authorization|token|client|device-id|device-name|client-version|language))$/i.test(
        key,
      )
    )
      headers.set(key, value);
  }
  const client = new URL(request.url);
  // Library filters can have repeated keys and encoded values. Keep the original
  // query for those reads only, without using the client's origin or path.
  let search = client.search;
  if (!route.library) {
    const query = new URLSearchParams();
    for (const [key, value] of client.searchParams) {
      if (
        /^(?:api_key|x-emby-(?:token|client|device-id|device-name|client-version|authorization))$/i.test(key)
      )
        query.set(key, value);
    }
    search = query.toString();
  }
  let body: string | undefined;
  if (route.login) {
    headers.set('Content-Type', 'application/json');
    const credentials = await readJSON(request, 16 * 1024);
    diagnostic?.login(credentials);
    body = JSON.stringify(credentials);
  }
  const controller = new AbortController();
  const { signal } = controller;
  const deadline = setTimeout(() => controller.abort(), 15000);
  try {
    for (const base of embyBases(primary)) {
      const url = new URL(`${base}/${route.operation}`);
      url.search = search;
      diagnostic?.send(headers, url.searchParams);
      const upstream = await fetch(url, { method: route.method, headers, body, redirect: 'manual', signal });
      diagnostic?.receive(upstream);
      if (!upstream.ok) {
        await upstream.body?.cancel();
        if (upstream.status === 404 || upstream.status === 405) continue;
        if (upstream.status < 400) throw new EmbyDiscoveryError('主线路发生重定向，请检查地址', 422);
        throw new EmbyDiscoveryError('主线路拒绝请求', upstream.status);
      }
      if (upstream.status === 204 || route.operation === 'Sessions/Logout') {
        await upstream.body?.cancel();
        return new Response(null, { status: 204 });
      }
      if (route.library) {
        // Catalog pages can exceed the discovery limit. Stream JSON without
        // rounding Emby tick values or copying upstream cookies and cache headers.
        if (!isJSONResponse(upstream)) {
          await upstream.body?.cancel();
          throw new EmbyDiscoveryError('主线路未返回媒体库 JSON 数据');
        }
        if (request.method === 'HEAD') await upstream.body?.cancel();
        return new Response(request.method === 'HEAD' ? null : upstream.body, {
          status: upstream.status,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
      const data = await responseJSON(upstream, 'Emby');
      if (route.login) diagnostic?.session(data);
      return Response.json(data);
    }
    throw new EmbyDiscoveryError('主线路未提供此接口', 404);
  } catch (error) {
    if (error instanceof EmbyDiscoveryError) throw error;
    if (signal.aborted) throw new EmbyDiscoveryError('连接主线路超时', 504);
    throw new EmbyDiscoveryError('无法连接主线路');
  } finally {
    // After a library response is handed to the client, its stream can outlive
    // the connection deadline. Other responses are read within the deadline.
    clearTimeout(deadline);
  }
}
