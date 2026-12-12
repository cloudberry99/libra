import type { ServerConfig } from '../types';
import type { playerIcons } from '../../../.generated/player-icons';

export type ImportMode = 'direct' | 'lines';
export type PlayerLink = { url: string; warning?: string };

export const SUBPATH_IMPORT_NOTE = '不支持导入带子路径的线路，请使用「直接导入」。';

export type PlayerInfo = {
  name: string;
  icon?: keyof typeof playerIcons;
  initial: string;
  color: 'violet' | 'blue' | 'gold' | 'indigo' | 'mint' | 'pink';
} & (
  | { lineSupport: 'supported' | 'unverified'; lineSupportNote?: never }
  | { lineSupport: 'unsupported'; lineSupportNote: string }
);

export type PlayerAdapter = PlayerInfo & {
  build(config: ServerConfig, mode: ImportMode): PlayerLink;
};

// Encode query values once. A missing password and an empty one are distinct.
export function embyQuery(config: ServerConfig) {
  const params = new URLSearchParams({ type: 'emby' });
  const put = (key: string, value?: string) => {
    if (value !== undefined) params.set(key, value);
  };
  put('username', config.credentials?.username);
  put('password', config.credentials?.password);
  return { params, put };
}
