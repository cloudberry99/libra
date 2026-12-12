import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { playerIcons } from '../.generated/player-icons';
import { PlayerIcon } from '../src/client/components/PlayerIcon';
import { PLAYERS, lineEntryConfig, playerLink } from '../src/shared/players';
import { legacyServer } from './helpers/storage';

test('player badges embed the matching local icon and fall back to a decorative initial', () => {
  assert.deepEqual(PLAYERS.flatMap((player) => player.icon ?? []).sort(), Object.keys(playerIcons).sort());
  for (const player of PLAYERS) {
    if (!player.icon) continue;
    assert.equal(player.icon.split('.')[0], player.id);
    const data = readFileSync(`src/shared/players/icons/${player.icon}`, 'base64');
    const markup = renderToStaticMarkup(createElement(PlayerIcon, { player }));
    assert.match(markup, /<img [^>]*src="data:image\//);
    assert.ok(markup.includes(`;base64,${data}"`), player.id);
    assert.ok(markup.includes('alt=""'));
  }
  const fallback = { ...PLAYERS[0], icon: undefined, initial: 'X' };
  const markup = renderToStaticMarkup(createElement(PlayerIcon, { player: fallback }));
  assert.match(markup, /<span [^>]*aria-hidden="true">X<\/span>/);
});

test('registered players have stable identities and consistent import capabilities', () => {
  assert.equal(PLAYERS[0].id, 'libra');
  assert.equal(new Set(PLAYERS.map(({ name }) => name)).size, PLAYERS.length);
  const server = {
    ...legacyServer,
    config: { ...legacyServer.config, primary: { url: 'https://media.example.com' } },
  };
  const entry = lineEntryConfig(server, 'https://manager.example.com');
  for (const player of PLAYERS) {
    assert.match(player.id, /^[a-z][a-z0-9_-]*$/);
    assert.ok(player.name.trim() && player.initial.trim());
    const direct = playerLink(player.id, server.config);
    assert.ok(direct.url, player.id);
    const remote = playerLink(player.id, entry, 'lines');
    if (player.lineSupport === 'unsupported') {
      assert.ok(player.lineSupportNote?.trim(), player.id);
      assert.equal(remote.url, '');
      assert.equal(remote.warning, `${player.name} ${player.lineSupportNote}`);
    } else {
      assert.ok(remote.url, player.id);
      assert.notEqual(remote.url, direct.url);
    }
  }
});

test('EplayerX direct imports work without alternates and preserve an explicitly empty password', () => {
  const { url } = playerLink('eplayerx', {
    type: 'emby',
    primary: { url: 'https://media.example.com/emby' },
    credentials: { password: '' },
  });
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
    type: 'emby',
    href: 'https://media.example.com/emby',
    password: '',
  });
});
