import { numberedPlayer } from './numbered';

export const hills = numberedPlayer({
  scheme: 'hills',
  name: 'Hills',
  icon: 'hills.svg',
  initial: 'H',
  color: 'mint',
  lineSupport: 'unverified',
  titles: 'server',
});
