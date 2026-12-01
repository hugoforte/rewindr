import { describe, expect, it } from 'vitest';
import { PackError, parsePack } from '../../src/game/pack';
import { song } from './fixtures';

function pack(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'rewindr-pack',
    version: 1,
    id: 'test',
    name: 'Test pack',
    license: 'CC0-1.0',
    songs: [song('a', 1970), song('b', 1980)],
    ...overrides,
  };
}

function problems(input: unknown): string[] {
  try {
    parsePack(input);
  } catch (e) {
    if (e instanceof PackError) return e.problems;
    throw e;
  }
  throw new Error('expected parsePack to refuse');
}

describe('parsePack', () => {
  it('accepts a valid pack and returns its songs', () => {
    const out = parsePack(pack());
    expect(out.id).toBe('test');
    expect(out.songs.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('refuses something that is not a pack', () => {
    expect(problems(null)).toEqual(['a pack must be a JSON object']);
    expect(problems(pack({ format: 'other' }))).toContain('format must be "rewindr-pack"');
    expect(problems(pack({ version: 2 }))).toContain(
      'version 2 is not supported; this app reads version 1',
    );
  });

  it('names every problem with the song it is in', () => {
    const bad = pack({
      songs: [
        { ...song('a', 1970), year: 1970.5 },
        { ...song('b', 1980), spotify: 'https://open.spotify.com/track/x' },
        { ...song('c', 1990), title: '' },
        song('a', 2000),
      ],
    });
    expect(problems(bad)).toEqual([
      'song 1 (a): year must be a whole number from 1900 to 2100',
      'song 2 (b): spotify must be a 22-character Spotify track id',
      'song 3 (c): title must be a non-empty string',
      'song 4 (a): id is used twice',
    ]);
  });

  it('refuses a pack with no songs', () => {
    expect(problems(pack({ songs: [] }))).toContain('songs must be a non-empty array');
  });

  it('puts the problems in the error message', () => {
    expect(() => parsePack(pack({ id: '' }))).toThrow(/pack is not valid: id must be/);
  });
});
