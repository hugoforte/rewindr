import { describe, expect, it } from 'vitest';
import { parsePack } from '../../src/game/pack';
import starter from '../../src/packs/starter.json';

describe('the starter pack', () => {
  const pack = parsePack(starter);

  it('is a valid pack of at least 150 songs under CC0', () => {
    expect(pack.songs.length).toBeGreaterThanOrEqual(150);
    expect(pack.license).toBe('CC0-1.0');
  });

  it('spans the 1950s to the 2020s with at least 15 songs a decade', () => {
    const decades = new Map<number, number>();
    for (const s of pack.songs) {
      const d = Math.floor(s.year / 10) * 10;
      decades.set(d, (decades.get(d) ?? 0) + 1);
    }
    for (let d = 1950; d <= 2020; d += 10) expect(decades.get(d) ?? 0).toBeGreaterThanOrEqual(15);
  });

  it('never links two songs to the same Spotify track', () => {
    const ids = pack.songs.map((s) => s.spotify);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('says where every year was checked', () => {
    for (const s of pack.songs) expect(s.yearSource).toMatch(/^\d{4} per .*MusicBrainz recording /);
  });
});
