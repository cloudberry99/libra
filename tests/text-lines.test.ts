import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLineText } from '../src/shared/text-lines';

const sample = `◆→ 目前线路 & 密码：fixture-only
默认端口 443
边缘线路
测试期间别直连
https://edge.example.com

以下规则仅供测试
# Example
[Rule]
DOMAIN,edge.example.com,PROXY
DOMAIN-SUFFIX,example.com,DIRECT
在线人数 1
[2000-01-01]

◆→ 目前线路 & 密码：another-fixture
主线路「默认」
https://main.example.com:443
备用线路「可选」
https://backup.example.com:443
弹幕源「示例」
https://comments.example.com/private=1

白名单线路：
https://w1.example.com:443
http://w2.example.com:80
请检查配置
注：测试说明

◆ 📁 我的线路 ＆ 密码

· 账号：demo
· 密码：test-only
· 所属服务器：演示媒体库
· 当前可用线路：
缓存线路：https://cdn.example.com:443
普通线路：https://direct.example.com:443
备用 A：http://line.example.com:80
备用 B：http://192.0.2.1:8096
备用 C：https://cn.example.com:8443
备用 D：http://192.0.2.2:8096

备用 IP 1(甲)：http://192.0.2.3:8096
备用 IP 2(乙)：http://192.0.2.4:8096
[2000-01-02]`;

test('recognizes three message formats without mixing services or importing rules and comment feeds', () => {
  const result = parseLineText(sample.replaceAll('\n', '\r\n'));
  assert.equal(result.groups.length, 3);
  const [first, second, third] = result.groups;
  assert.deepEqual(first.lines, [{ url: 'https://edge.example.com', name: '边缘线路' }]);
  assert.deepEqual(second.lines, [
    { url: 'https://main.example.com', name: '主线路' },
    { url: 'https://backup.example.com', name: '备用线路' },
    { url: 'https://w1.example.com', name: '白名单线路 1' },
    { url: 'http://w2.example.com', name: '白名单线路 2' },
  ]);
  assert.equal(third.name, '演示媒体库');
  assert.equal(third.lines.length, 8);
  assert.deepEqual(third.lines[4], { name: '备用 C', url: 'https://cn.example.com:8443' });
  assert.deepEqual(third.lines[7], { name: '备用 IP 2(乙)', url: 'http://192.0.2.4:8096' });
  assert.equal(result.skipped, 1);
});

test('connection warnings do not replace a pending line label', () => {
  for (const warning of ['维护中别直连', '弱网下必卡', '严禁转发']) {
    const { groups } = parseLineText(`备用线路\n${warning}\nhttps://backup.example.com`);
    assert.equal(groups[0].lines[0].name, '备用线路');
  }
});

test('normalizes and deduplicates within each server, retaining ports, paths and different protocols', () => {
  const result = parseLineText(`服务器名称：家庭
主线: HTTPS://MEDIA.EXAMPLE.COM:443/base/
重复 https://media.example.com/base
http://media.example.com:80/base
https://[2001:db8::2]:8920/emby
---
服务器：另一台
https://media.example.com/base
服务器：第三台
https://media.example.com:9443`);
  assert.equal(result.duplicates, 1);
  assert.deepEqual(result.groups[0], {
    name: '家庭',
    lines: [
      { url: 'https://media.example.com/base', name: '主线' },
      { url: 'http://media.example.com/base', name: '线路 2' },
      { url: 'https://[2001:db8::2]:8920/emby', name: '线路 3' },
    ],
  });
  assert.deepEqual(
    result.groups.map((g) => g.name),
    ['家庭', '另一台', '第三台'],
  );
});
test('ignores credentials, unrelated links, malformed and unsafe addresses', () => {
  const result = parseLineText(`账号：placeholder
密码：https://password.example.com
https://bad.example.com:99999
https://a:b@media.example.com
https://media.example.com/?key=secret
教程：https://guide.example.com
# https://ignore.example.com
规则：https://ignore.example.com`);
  assert.equal(result.groups.length, 0);
  assert.equal(result.skipped, 4);
});
test('bounds large pasted lists', () => {
  assert.throws(
    () => parseLineText(Array.from({ length: 513 }, (_, i) => 'https://a' + i + '.example.com').join('\n')),
    /512/,
  );
});

test('separate account headers and non-playback titles cannot become line names', () => {
  const result = parseLineText(`服务器：测试账号
https://demo.example.com
账号：demo
弹幕源（示例）
https://ignore.example.com
白名单：
https://second.example.com
服务器：https://third.example.com`);
  assert.deepEqual(result.groups, [
    { name: undefined, lines: [{ url: 'https://demo.example.com', name: '线路 1' }] },
    {
      lines: [
        { url: 'https://second.example.com', name: '白名单线路 1' },
        { url: 'https://third.example.com', name: '服务器' },
      ],
    },
  ]);
});

test('a split credential value is never treated as a label or playback address', () => {
  for (const key of ['密码：', '◇→ 目前线路 & 用户密码：', '账号:', 'Token:']) {
    for (const value of ['fixture-only', 'https://secret.example.com', '***']) {
      const result = parseLineText([key, '', value, 'https://play.example.com'].join('\n'));
      assert.deepEqual(result.groups, [{ lines: [{ url: 'https://play.example.com', name: '线路 1' }] }]);
    }
  }
});

test('non-playback sections cover consecutive URLs until the next playback heading or server', () => {
  const result = parseLineText(`弹幕源「示例」
https://comments.example.com
节点二
https://comments2.example.com/private=1
白名单线路：
https://play.example.com
订阅：https://other.example.com
https://other2.example.com
---
https://play2.example.com`);
  assert.equal(result.skipped, 4);
  assert.deepEqual(
    result.groups.map((group) => group.lines.map((line) => line.url)),
    [['https://play.example.com'], ['https://play2.example.com']],
  );
});
