import { isSong } from './pack';
import type { GameState } from './types';

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isSongList(x: unknown): boolean {
  return Array.isArray(x) && x.every(isSong);
}

/**
 * Checks a saved game read back from storage. Returns it typed when it is a game of this schema
 * and holds together, otherwise null, so a stale or damaged save is dropped rather than played.
 */
export function restoreGame(input: unknown): GameState | null {
  if (!isObject(input) || input['schema'] !== 1) return null;
  const { target, players, deck, discarded, seat, phase, current, result, winners, endReason } =
    input;
  if (typeof target !== 'number' || !Number.isInteger(target)) return null;
  if (!Array.isArray(players) || players.length === 0) return null;
  if (
    !players.every((p) => isObject(p) && typeof p['name'] === 'string' && isSongList(p['timeline']))
  ) {
    return null;
  }
  if (!isSongList(deck) || !isSongList(discarded)) return null;
  if (typeof seat !== 'number' || !Number.isInteger(seat) || seat < 0 || seat >= players.length) {
    return null;
  }
  if (phase !== 'listening' && phase !== 'revealed' && phase !== 'over') return null;
  if (phase === 'over' ? current !== null : !isSong(current)) return null;
  if (phase === 'revealed') {
    if (
      !isObject(result) ||
      typeof result['gap'] !== 'number' ||
      typeof result['correct'] !== 'boolean'
    ) {
      return null;
    }
  } else if (result !== null) {
    return null;
  }
  if (
    !Array.isArray(winners) ||
    !winners.every((w) => Number.isInteger(w) && w >= 0 && w < players.length)
  ) {
    return null;
  }
  if (endReason !== null && endReason !== 'target' && endReason !== 'deck-empty') return null;
  return input as unknown as GameState;
}
