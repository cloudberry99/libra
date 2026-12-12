import { SUBPATH_IMPORT_NOTE } from './adapter';
import { numberedPlayer } from './numbered';

export const rex = numberedPlayer({
  scheme: 'rex',
  name: 'Rex',
  icon: 'rex.webp',
  initial: 'R',
  color: 'indigo',
  lineSupport: 'unsupported',
  lineSupportNote: SUBPATH_IMPORT_NOTE,
  titles: 'line',
});
