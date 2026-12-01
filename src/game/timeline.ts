import type { Song } from './types';

function checkGap(timeline: readonly Song[], gap: number): void {
  if (!Number.isInteger(gap) || gap < 0 || gap > timeline.length) {
    throw new RangeError(
      `gap ${gap} does not exist in a timeline of ${timeline.length} songs (0 to ${timeline.length})`,
    );
  }
}

/**
 * Gap `g` is the space before `timeline[g]`: 0 is before the first song, `timeline.length` after
 * the last. A year is right there when it is no earlier than the song on the left and no later
 * than the song on the right, so a year equal to a neighbor's is right on either side of it.
 */
export function isCorrectPlacement(timeline: readonly Song[], gap: number, year: number): boolean {
  checkGap(timeline, gap);
  const left = timeline[gap - 1];
  const right = timeline[gap];
  return (left === undefined || left.year <= year) && (right === undefined || year <= right.year);
}

export function insertAt(timeline: readonly Song[], gap: number, song: Song): Song[] {
  checkGap(timeline, gap);
  return [...timeline.slice(0, gap), song, ...timeline.slice(gap)];
}
