import { embyQuery, type PlayerAdapter, type PlayerInfo } from './adapter';

// Some import protocols split the primary address and number the backups.
export function numberedPlayer({
  scheme,
  titles,
  ...metadata
}: PlayerInfo & {
  scheme: string;
  titles: 'server' | 'line';
}): PlayerAdapter {
  return {
    ...metadata,
    build(config, mode) {
      const primary = new URL(config.primary.url);
      if (primary.pathname !== '/' && mode === 'direct') {
        return {
          url: '',
          warning: `${metadata.name} 已知导入协议未明确支持主线路的基础路径，请在播放器中手动添加完整地址。`,
        };
      }
      const { params, put } = embyQuery(config);
      put('scheme', primary.protocol.slice(0, -1));
      put('host', mode === 'lines' ? primary.hostname + primary.pathname : primary.hostname);
      put('port', primary.port || (primary.protocol === 'https:' ? '443' : '80'));
      put('title', titles === 'line' ? config.primary.name || '主线路' : config.name);
      config.alternates?.forEach((line, index) => {
        put(`line${index + 1}`, line.url);
        put(`line${index + 1}title`, titles === 'line' ? line.name || `线路${index + 1}` : line.name);
      });
      return { url: `${scheme}://import?${params}` };
    },
  };
}
