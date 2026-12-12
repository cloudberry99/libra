import type { PlayerAdapter } from './adapter';

export function base64url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const libra: PlayerAdapter = {
  name: 'Libra',
  icon: 'libra.webp',
  initial: 'L',
  color: 'violet',
  lineSupport: 'supported',
  build(config) {
    // Libra v1 deliberately excludes the logo and any management-only fields.
    const { type, name, note, credentials, primary, alternates } = config;
    return {
      url: `libra://import/server?v=1&data=${base64url(JSON.stringify({ type, name, note, credentials, primary, alternates }))}`,
    };
  },
};
