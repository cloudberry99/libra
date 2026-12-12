import { isJSONResponse } from './request';

// Only emit fixed labels, booleans, statuses, counts and timing. Never retain
// the Request, a path fragment, a header value or a parsed body on this object.
const operations = [
  'system/info/public',
  'system/info',
  'system/ping',
  'system/ext/serverdomains',
  'system/endpoint',
  'users/authenticatebyname',
  'users/me',
  'users/public',
  'users/*',
  'users/*/views',
  'users/*/items',
  'users/*/items/resume',
  'users/*/items/latest',
  'users/*/items/root',
  'users/*/items/*',
  'users/*/images/primary',
  'items',
  'items/*/playbackinfo',
  'items/*/download',
  'items/*/images/primary',
  'items/*/images/logo',
  'items/*/images/backdrop',
  'items/*/images/backdrop/*',
  'items/*/images/thumb',
  'items/*/images/banner',
  'items/counts',
  'items/latest',
  'items/*',
  'userviews',
  'sessions',
  'sessions/logout',
  'sessions/capabilities',
  'sessions/capabilities/full',
  'displaypreferences/*',
  'branding/configuration',
  'shows/nextup',
  'library/virtualfolders',
  'genres',
  'search/hints',
  'videos/*/stream',
  'audio/*/stream',
  'devices',
];
const roots = new Set(operations.map((op) => op.split('/')[0]));

function operation(path: string) {
  const parts = path
    .toLowerCase()
    .replace(/^\/lines\/[^/]*/, '')
    .replace(/^\/emby\//, '/')
    .split('/')
    .filter(Boolean);
  if (!/^\/(?:lines|emby)(?:\/|$)/i.test(path) && !roots.has(parts[0])) return;
  return (
    operations.find((op) => {
      const pattern = op.split('/');
      return pattern.length === parts.length && pattern.every((name, i) => name === '*' || name === parts[i]);
    }) ?? 'other'
  );
}

function present(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0;
}

function identity(headers: Headers, params: URLSearchParams) {
  const query = new Map<string, string>();
  for (const [key, value] of params) if (present(value)) query.set(key.toLowerCase(), value);
  const auth = [
    headers.get('authorization'),
    headers.get('x-emby-authorization'),
    headers.get('x-mediabrowser-authorization'),
    query.get('x-emby-authorization'),
  ]
    .filter(Boolean)
    .map((value) =>
      value!.replace(/"(?:\\.|[^"\\])*(?:"|$)/g, (quoted) => (quoted.slice(1, -1).trim() ? '_' : '')),
    );
  const tokenHeader = present(headers.get('x-emby-token')) || present(headers.get('x-mediabrowser-token'));
  const tokenQuery = query.has('api_key') || query.has('x-emby-token');
  const tokenAuth = auth.some(
    (value) => /^Bearer\s+\S/i.test(value) || /(?:^|[\s,])token\s*=\s*[^\s,]/i.test(value),
  );
  return {
    token: tokenHeader || tokenQuery || tokenAuth,
    tokenHeader,
    tokenQuery,
    tokenAuth,
    authorization: auth.length > 0,
    userAgent: present(headers.get('user-agent')),
    deviceId:
      present(headers.get('x-emby-device-id')) ||
      query.has('x-emby-device-id') ||
      auth.some((value) => /(?:^|[\s,])deviceid\s*=\s*[^\s,]/i.test(value)),
    language: headers.has('x-emby-language') || headers.has('accept-language'),
    queryCount: params.size,
  };
}

export function lineDiagnostics(request: Request, until?: string) {
  if (!until || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(until)) return;
  const expiry = Date.parse(until);
  if (
    !(expiry > Date.now()) ||
    new Date(expiry).toISOString() !== (until.includes('.') ? until : until.replace('Z', '.000Z'))
  )
    return;
  const url = new URL(request.url);
  const label = operation(url.pathname);
  if (!label) return;
  const start = Date.now();
  const method = ['GET', 'POST', 'HEAD', 'OPTIONS', 'PUT', 'DELETE', 'PATCH'].includes(request.method)
    ? request.method
    : 'other';
  const entry = /^\/lines\//i.test(url.pathname);
  const incoming = identity(request.headers, url.searchParams);
  const attempts: { status: number; ms: number; json: boolean; tokenHeader: boolean }[] = [];
  let forwarded: ReturnType<typeof identity> | undefined;
  let login: { username: boolean; passwordField: boolean } | undefined;
  let result: { accessToken: boolean; userId: boolean; sessionInfo: boolean; serverId: boolean } | undefined;
  let lines: number | undefined;
  let sent = start;
  return {
    stage: 'routing',
    login(body: Record<string, unknown>) {
      login = {
        username: present(body.Username) || present(body.username),
        passwordField: ['Pw', 'Password', 'pw', 'password'].some((key) => Object.hasOwn(body, key)),
      };
    },
    session(body: Record<string, unknown>) {
      const user = body.User as { Id?: unknown } | undefined;
      result = {
        accessToken: present(body.AccessToken),
        userId: present(user?.Id),
        sessionInfo: !!body.SessionInfo,
        serverId: present(body.ServerId),
      };
    },
    local(count: number) {
      lines = count;
      this.stage = 'local-lines';
    },
    send(headers: Headers, params: URLSearchParams) {
      sent = Date.now();
      forwarded = identity(headers, params);
      this.stage = 'primary';
    },
    receive(response: Response) {
      attempts.push({
        status: response.status,
        ms: Date.now() - sent,
        json: isJSONResponse(response),
        tokenHeader:
          present(response.headers.get('x-emby-token')) ||
          present(response.headers.get('x-mediabrowser-token')),
      });
      this.stage = 'primary-response';
    },
    finish(status: number) {
      if (Date.now() >= expiry) return;
      console.log(
        JSON.stringify({
          event: 'line_diagnostic',
          method,
          entry,
          operation: label,
          stage: this.stage,
          status,
          ms: Date.now() - start,
          incoming,
          forwarded,
          attempts,
          login,
          result,
          lines,
        }),
      );
    },
  };
}

export type LineDiagnostics = ReturnType<typeof lineDiagnostics>;
