import { embyQuery, SUBPATH_IMPORT_NOTE, type PlayerAdapter } from './adapter';

export const eplayerx: PlayerAdapter = {
  name: 'EplayerX',
  icon: 'eplayerx.webp',
  initial: 'E',
  color: 'gold',
  lineSupport: 'unsupported',
  lineSupportNote: SUBPATH_IMPORT_NOTE,
  build(config) {
    const { params, put } = embyQuery(config);
    const alternates = config.alternates ?? [];
    put('href', config.primary.url);
    put('name', config.name);
    put('remark', config.note);
    if (alternates.length) {
      // The adapter's inner list uses literal separators; do not silently corrupt them.
      if (alternates.some((line) => /[,;]/.test(line.url + (line.name ?? '')))) {
        return {
          url: '',
          warning: 'EplayerX 的备用线路格式不能无损表达逗号或分号，请在播放器中手动填写。',
        };
      }
      put('backupHref', alternates.map((line) => `${line.url};${line.name ?? ''}`).join(','));
    }
    return { url: `eplayerx://add-or-update?${params}` };
  },
};
