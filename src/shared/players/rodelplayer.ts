import { embyQuery, type PlayerAdapter } from './adapter';

// https://player.richasy.net/zh/docs/reference/protocol-link/
export const rodelplayer: PlayerAdapter = {
  name: '小幻',
  icon: 'rodelplayer.png',
  initial: 'R',
  color: 'pink',
  lineSupport: 'supported',
  build(config) {
    if (!config.credentials?.username) {
      return { url: '', warning: '小幻导入需要用户名，请先在服务器设置中填写 Emby 账号。' };
    }
    const primary = new URL(config.primary.url);
    const { params, put } = embyQuery(config);
    put('title', config.name);
    put('scheme', primary.protocol.slice(0, -1));
    put('host', primary.hostname);
    put('port', primary.port || (primary.protocol === 'https:' ? '443' : '80'));
    // The protocol uses a relative reverse-proxy path, e.g. path=dav.
    if (primary.pathname !== '/') put('path', primary.pathname.slice(1));
    config.alternates?.forEach((line, index) => {
      put(`line${index + 1}`, line.url);
      put(`line${index + 1}title`, line.name || `线路${index + 1}`);
    });
    return { url: `rodelplayer://import?${params}` };
  },
};
