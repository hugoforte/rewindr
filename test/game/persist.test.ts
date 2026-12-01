import { describe, expect, it } from 'vitest';
import { createGame, reduce } from '../../src/game/game';
import { restoreGame } from '../../src/game/persist';
import { seededRandom } from '../../src/game/random';
import { songs } from './fixtures';

describe('restoreGame', () => {
  const state = reduce(
    createGame({
      playerNames: ['Ada', 'Bo'],
      target: 5,
      songs: songs(20),
      random: seededRandom(9),
    }),
    { type: 'place', gap: 0 },
  );

  it('round-trips a game through JSON', () => {
    expect(restoreGame(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('returns null for anything that is not a saved game of this schema', () => {
    expect(restoreGame(null)).toBeNull();
    expect(restoreGame('nope')).toBeNull();
    expect(restoreGame({ ...state, schema: 2 })).toBeNull();
    expect(restoreGame({ ...state, players: 'x' })).toBeNull();
    expect(restoreGame({ ...state, phase: 'dancing' })).toBeNull();
    expect(restoreGame({ ...state, seat: 7 })).toBeNull();
    expect(restoreGame({ ...state, current: null })).toBeNull();
  });
});
