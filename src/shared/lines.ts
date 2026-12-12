import type { Endpoint, ServerRecord } from './types';
import { baseURL, InputError } from './validation';

// Existing records and batch imports already have a stable random UUID.
export const lineSuffixOf = (server: ServerRecord) => server.lineSuffix ?? server.id;
export const lineURL = (origin: string, suffix: string) => `${origin}/lines/${suffix}`;
export const lineSuffixPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export function validateLineSuffix(value: unknown): string {
  if (typeof value !== 'string' || !lineSuffixPattern.test(value.trim()))
    throw new InputError('线路后缀需为 1–64 位英文字母、数字、短横线或下划线，开头须为字母或数字');
  return value.trim().toLowerCase();
}

export function draftLineURLs(existing: Endpoint[]) {
  const seen = new Set<string>();
  for (const line of existing) {
    try {
      seen.add(baseURL(line.url));
    } catch {
      /* Keep unfinished manual rows in the form. */
    }
  }
  return seen;
}

export function newAlternateLines(
  primary: Endpoint,
  existing: Endpoint[],
  discovered: Endpoint[],
): Endpoint[] {
  const seen = draftLineURLs(existing);
  seen.add(baseURL(primary.url));
  const additional: Endpoint[] = [];
  for (const line of discovered) {
    const url = baseURL(line.url);
    if (seen.has(url)) continue;
    seen.add(url);
    // Use the same canonical address for comparison and the saved draft.
    additional.push({ ...line, url });
  }
  return additional;
}
