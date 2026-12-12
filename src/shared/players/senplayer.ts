import { embyQuery, type PlayerAdapter } from './adapter';

export const senplayer: PlayerAdapter = {
  name: 'SenPlayer',
  icon: 'senplayer.webp',
  initial: 'S',
  color: 'blue',
  lineSupport: 'supported',
  build(config) {
    const { params, put } = embyQuery(config);
    const alternates = config.alternates ?? [];
    put('name', config.name);
    put('note', config.note);
    put('icon', config.logo);
    put('address', config.primary.url);
    alternates.forEach((line, index) => {
      put(`address${index + 1}`, line.url);
      put(`address${index + 1}name`, line.name);
    });
    return { url: `senplayer://importserver?${params}` };
  },
};
