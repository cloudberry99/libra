import type { ServerRecord } from '../shared/types';
export const titleOf = (server: ServerRecord) =>
  server.config.name || new URL(server.config.primary.url).hostname;
