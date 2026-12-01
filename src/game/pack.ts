import type { Pack, Song } from './types';

export const PACK_FORMAT = 'rewindr-pack';
export const PACK_VERSION = 1;

/** A pack that failed validation; `problems` lists every reason, one line each. */
export class PackError extends Error {
  constructor(public readonly problems: string[]) {
    super(`pack is not valid: ${problems.join('; ')}`);
    this.name = 'PackError';
  }
}

const SPOTIFY_TRACK_ID = /^[0-9A-Za-z]{22}$/;

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isText(x: unknown): x is string {
  return typeof x === 'string' && x.trim().length > 0;
}

/** Every problem with one song, or none. */
export function songProblems(x: unknown): string[] {
  if (!isObject(x)) return ['must be an object'];
  const out: string[] = [];
  for (const key of ['id', 'title', 'artist', 'yearSource'] as const) {
    if (!isText(x[key])) out.push(`${key} must be a non-empty string`);
  }
  const year = x['year'];
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 1900 || year > 2100) {
    out.push('year must be a whole number from 1900 to 2100');
  }
  if (typeof x['spotify'] !== 'string' || !SPOTIFY_TRACK_ID.test(x['spotify'])) {
    out.push('spotify must be a 22-character Spotify track id');
  }
  return out;
}

export function isSong(x: unknown): x is Song {
  return songProblems(x).length === 0;
}

/** Validates a parsed pack file and returns it typed, or throws a PackError naming every problem. */
export function parsePack(input: unknown): Pack {
  if (!isObject(input)) throw new PackError(['a pack must be a JSON object']);
  const problems: string[] = [];
  if (input['format'] !== PACK_FORMAT) problems.push(`format must be "${PACK_FORMAT}"`);
  if (input['version'] !== PACK_VERSION) {
    problems.push(
      `version ${String(input['version'])} is not supported; this app reads version ${PACK_VERSION}`,
    );
  }
  for (const key of ['id', 'name', 'license'] as const) {
    if (!isText(input[key])) problems.push(`${key} must be a non-empty string`);
  }
  const songs = input['songs'];
  if (!Array.isArray(songs) || songs.length === 0) {
    problems.push('songs must be a non-empty array');
  } else {
    const ids = new Set<string>();
    songs.forEach((s: unknown, i) => {
      const id = isObject(s) && isText(s['id']) ? s['id'] : null;
      const label = id === null ? `song ${i + 1}` : `song ${i + 1} (${id})`;
      for (const p of songProblems(s)) problems.push(`${label}: ${p}`);
      if (id !== null) {
        if (ids.has(id)) problems.push(`${label}: id is used twice`);
        ids.add(id);
      }
    });
  }
  if (problems.length) throw new PackError(problems);
  return input as unknown as Pack;
}
