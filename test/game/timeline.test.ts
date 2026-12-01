import { describe, expect, it } from 'vitest';
import { insertAt, isCorrectPlacement } from '../../src/game/timeline';
import { song } from './fixtures';

const timeline = [song('a', 1965), song('b', 1972), song('c', 1972), song('d', 1990)];

describe('isCorrectPlacement', () => {
  it('accepts a year before the first card in the first gap', () => {
    expect(isCorrectPlacement(timeline, 0, 1958)).toBe(true);
  });

  it('accepts a year after the last card in the last gap', () => {
    expect(isCorrectPlacement(timeline, 4, 2003)).toBe(true);
  });

  it('accepts a year between its neighbors', () => {
    expect(isCorrectPlacement(timeline, 1, 1969)).toBe(true);
    expect(isCorrectPlacement(timeline, 3, 1980)).toBe(true);
  });

  it('rejects a year outside its neighbors', () => {
    expect(isCorrectPlacement(timeline, 0, 1970)).toBe(false);
    expect(isCorrectPlacement(timeline, 1, 1980)).toBe(false);
    expect(isCorrectPlacement(timeline, 4, 1985)).toBe(false);
    expect(isCorrectPlacement(timeline, 2, 1960)).toBe(false);
  });

  it('accepts an equal year on either side of the card it equals', () => {
    expect(isCorrectPlacement(timeline, 0, 1965)).toBe(true);
    expect(isCorrectPlacement(timeline, 1, 1965)).toBe(true);
    expect(isCorrectPlacement(timeline, 1, 1972)).toBe(true);
    expect(isCorrectPlacement(timeline, 2, 1972)).toBe(true);
    expect(isCorrectPlacement(timeline, 3, 1972)).toBe(true);
    expect(isCorrectPlacement(timeline, 4, 1990)).toBe(true);
  });

  it('accepts anything on an empty timeline', () => {
    expect(isCorrectPlacement([], 0, 1999)).toBe(true);
  });

  it('refuses a gap that does not exist', () => {
    expect(() => isCorrectPlacement(timeline, 5, 1999)).toThrow(/gap 5/);
    expect(() => isCorrectPlacement(timeline, -1, 1999)).toThrow(/gap -1/);
    expect(() => isCorrectPlacement(timeline, 1.5, 1999)).toThrow(/gap 1.5/);
  });
});

describe('insertAt', () => {
  it('returns a new timeline with the song in the gap', () => {
    const out = insertAt(timeline, 1, song('x', 1969));
    expect(out.map((s) => s.id)).toEqual(['a', 'x', 'b', 'c', 'd']);
    expect(timeline).toHaveLength(4);
  });
});
