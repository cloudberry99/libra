import { baseURL, InputError } from './validation';
import type { Endpoint } from './types';

export interface LineGroup {
  name?: string;
  lines: Endpoint[];
}

// Only keep short labels. In particular, never use an account/password banner
// as the name of a line, even when the URL is on the following row.
function label(text: string) {
  const value = text
    .split('「')[0]
    .trim()
    .replace(/[：:]$/, '')
    .trim();
  if (
    !value ||
    value.length > 100 ||
    /密码|账号|帐号|用户名|口令|token|password|username|https?:|请|勿|严禁|别直连|必卡|端口|分流|代理软件|在线|注意|^注[:：]|[，。！]|当前可用线路/i.test(
      value,
    )
  )
    return '';
  return value;
}

const unrelated = /弹幕|订阅|教程|官网|公告|群组|密码|账号|用户名|口令|token|password|username/i;

export function parseLineText(input: string) {
  const groups: LineGroup[] = [];
  let group: LineGroup = { lines: [] };
  const seen = new Set<string>();
  let pending = '';
  let skipValue = false;
  let nonPlayback = false;
  let whitelist = 0;
  let skipped = 0;
  let duplicates = 0;
  let count = 0;
  function nextGroup() {
    if (group.lines.length) groups.push(group);
    group = { lines: [] };
    seen.clear();
    pending = '';
    nonPlayback = false;
    whitelist = 0;
  }

  for (const raw of input.split(/\r\n?|\n/)) {
    if (skipValue && raw.trim()) {
      skipValue = false;
      continue;
    }
    const row = raw.trim().replace(/^[^\p{L}\p{N}\[\]#-]+/u, '');
    if (!row) continue;
    if (/^(?:(?:目前|我的)线路\s*[&＆]|-{3,}$)/.test(row)) {
      nextGroup();
      skipValue = /密码\s*[:：]$/.test(row);
      continue;
    }
    const server = /^(?:所属)?服务器(?:名称)?\s*[:：]\s*(.+)/.exec(row);
    if (server && !/https?:\/\//i.test(row)) {
      if (group.lines.length) nextGroup();
      group.name = label(server[1]) || undefined;
      continue;
    }
    if (/^(?:密码|账号|帐号|用户名|用户密码|口令|password|username|token)\s*[:：]/i.test(row)) {
      if (group.lines.length) nextGroup();
      skipValue = /[:：]$/.test(row);
      continue;
    }
    if (/^(?:#|\[Rule\]|DOMAIN[,\-]|IP-CIDR|注[:：]|请|以下|分流|规则)/i.test(row)) {
      pending = '';
      whitelist = 0;
      continue;
    }
    const address = /https?:\/\/[^\s<>"，。；、]+/i.exec(row);
    const prefix = address ? row.slice(0, address.index).trim() : row;
    if (unrelated.test(prefix)) {
      nonPlayback = true;
      pending = '';
      whitelist = 0;
    } else if (/线路|直连|中转|反代|主线|备用|白名单|优化|优选|电信|联通|移动|\bCF\b/i.test(prefix)) {
      nonPlayback = false;
    }
    if (nonPlayback) {
      if (address) skipped++;
      continue;
    }
    if (!address) {
      const title = label(row);
      if (title) {
        pending = title;
        whitelist = /^白名单(?:线路)?$/.test(title) ? 1 : 0;
      }
      continue;
    }
    if (prefix) whitelist = 0;
    const title = prefix ? label(prefix) : pending;
    pending = '';
    let url: string;
    try {
      url = baseURL(address[0]);
    } catch {
      skipped++;
      continue;
    }
    if (seen.has(url)) {
      duplicates++;
      continue;
    }
    if (++count > 512) throw new InputError('一次最多识别 512 条线路，请分批粘贴');
    seen.add(url);
    const name = whitelist ? `白名单线路 ${whitelist++}` : title || `线路 ${group.lines.length + 1}`;
    group.lines.push({ url, name });
  }
  nextGroup();
  return { groups, skipped, duplicates };
}
