import type { ServerConfig, ServerRecord } from './types';
import { lineSuffixOf, lineURL } from './lines';
import type { ImportMode, PlayerAdapter, PlayerLink } from './players/adapter';
import { libra } from './players/libra';
import { senplayer } from './players/senplayer';
import { eplayerx } from './players/eplayerx';
import { rex } from './players/rex';
import { rodelplayer } from './players/rodelplayer';
import { hills } from './players/hills';

export { base64url } from './players/libra';

// Registration order is display order. The first entry is the default.
const adapters = { libra, senplayer, eplayerx, rex, rodelplayer, hills } satisfies Record<
  string,
  PlayerAdapter
>;
export type PlayerId = keyof typeof adapters;

export const PLAYERS = (Object.keys(adapters) as PlayerId[]).map((id) => {
  const { build: _build, ...info } = adapters[id];
  return { id, ...info };
});

// The native client must discover the real addresses after importing just this one.
export function lineEntryConfig(server: ServerRecord, origin: string): ServerConfig {
  const { alternates: _alternates, ...config } = server.config;
  return { ...config, primary: { url: lineURL(origin, lineSuffixOf(server)), name: '获取线路（不可播放）' } };
}

export function playerLink(player: PlayerId, config: ServerConfig, mode: ImportMode = 'direct'): PlayerLink {
  const adapter = adapters[player];
  if (mode === 'lines' && adapter.lineSupport === 'unsupported')
    return { url: '', warning: `${adapter.name} ${adapter.lineSupportNote}` };
  return adapter.build(config, mode);
}
