export interface Endpoint {
  url: string;
  name?: string;
}
export interface DiscoveredLines {
  lines: Endpoint[];
  skipped: number;
}
export interface ServerConfig {
  type: 'emby';
  name?: string;
  note?: string;
  logo?: string;
  credentials?: { username?: string; password?: string };
  primary: Endpoint;
  alternates?: Endpoint[];
}
export interface ServerRecord {
  lineSuffix?: string;
  id: string;
  config: ServerConfig;
  enabled: boolean;
  version: string;
  createdAt: string;
  updatedAt: string;
}
export interface DashboardData {
  servers: ServerRecord[];
  iconLibraries: IconLibrary[];
  revisions: { servers: string; iconLibraries: string };
}
export type CatalogWrite<T> = T & { catalogRevision: string };
export type ServerImportResult = CatalogWrite<{ servers: ServerRecord[]; skipped: number }>;
export type ServerOrderResult = CatalogWrite<{ serverIds: string[] }>;
export interface IconLibrary {
  id: string;
  name: string;
  url: string;
  version: string;
  createdAt: string;
  updatedAt: string;
}
export interface LibraryIcon {
  name: string;
  url: string;
}
export interface IconCatalog {
  icons: LibraryIcon[];
  skipped: number;
}
export interface GitHubStatus {
  configured: boolean;
  version: string | null;
  updatedAt: string | null;
}
export type { PlayerId } from './players';
