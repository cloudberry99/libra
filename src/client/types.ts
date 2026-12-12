import type { IconLibrary, ServerRecord } from '../shared/types';
export type Page = 'servers' | 'icons' | 'security';
export type DialogState =
  | { kind: 'server'; server?: ServerRecord }
  | { kind: 'import'; serverId: string }
  | { kind: 'json' }
  | { kind: 'text' }
  | { kind: 'help' }
  | { kind: 'iconLibrary'; library?: IconLibrary }
  | { kind: 'deleteIconLibrary'; library: IconLibrary }
  | { kind: 'browseIcons'; library: IconLibrary }
  | { kind: 'githubSettings' }
  | { kind: 'deleteServer'; server: ServerRecord }
  | null;
