import { describe, expect, it } from 'vitest';
import { seededRandom, shuffle } from '../../src/game/random';

describe('shuffle', () => {
  const items = Array.from({ length: 50 }, (_, i) => i);

  it('returns every item exactly once', () => {
    const out = shuffle(items, seededRandom(1));
    expect(out).toHaveLength(items.length);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
  });

  it('does not change the input array', () => {
    const copy = [...items];
    shuffle(items, seededRandom(2));
    expect(items).toEqual(copy);
  });

  it('is reproducible for the same seed and differs between seeds', () => {
    expect(shuffle(items, seededRandom(3))).toEqual(shuffle(items, seededRandom(3)));
    expect(shuffle(items, seededRandom(3))).not.toEqual(shuffle(items, seededRandom(4)));
  });

  it('actually reorders', () => {
    expect(shuffle(items, seededRandom(5))).not.toEqual(items);
  });

  it('puts every item in every position with roughly equal frequency', () => {
    const n = 4;
    const counts = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const rng = seededRandom(6);
    const runs = 8000;
    for (let r = 0; r < runs; r++) {
      shuffle([0, 1, 2, 3], rng).forEach((item, pos) => {
        counts[item]![pos]!++;
      });
    }
    for (const row of counts) {
      for (const c of row) {
        expect(c / runs).toBeGreaterThan(0.22);
        expect(c / runs).toBeLessThan(0.28);
      }
    }
  });
});

describe('seededRandom', () => {
  it('stays in [0, 1)', () => {
    const rng = seededRandom(7);
    for (let i = 0; i < 1000; i++) {
      const x = rng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});
