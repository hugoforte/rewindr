import type { Song } from '../../src/game/types';

export function song(id: string, year: number): Song {
  return {
    id,
    title: `Title ${id}`,
    artist: `Artist ${id}`,
    year,
    spotify: '4uLU6hMCjMI75M1A2tKUQC',
    yearSource: 'test',
  };
}

/** `count` songs with ids s0, s1, … and years spread over 1950-2024. */
export function songs(count: number): Song[] {
  return Array.from({ length: count }, (_, i) => song(`s${i}`, 1950 + ((i * 7) % 75)));
}
