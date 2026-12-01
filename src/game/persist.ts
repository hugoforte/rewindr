import { MAX_TARGET, MIN_TARGET } from './game';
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
  const game = input as unknown as GameState;
  return holdsTogether(game) ? game : null;
}

/** The invariants the rules keep, so a save that breaks one is not played on and fails later. */
function holdsTogether(game: GameState): boolean {
  if (game.target < MIN_TARGET || game.target > MAX_TARGET) return false;
  for (const p of game.players) {
    for (let i = 1; i < p.timeline.length; i++) {
      if (p.timeline[i - 1]!.year > p.timeline[i]!.year) return false;
    }
  }
  if (game.result) {
    const { gap } = game.result;
    // A right answer is already in the timeline, so the gap it went in is one short of its end.
    const length = game.players[game.seat]!.timeline.length - (game.result.correct ? 1 : 0);
    if (!Number.isInteger(gap) || gap < 0 || gap > length) return false;
  }
  const ids = [
    ...game.players.flatMap((p) => p.timeline),
    ...game.deck,
    ...game.discarded,
    ...(game.phase === 'listening' ? [game.current!] : []),
  ].map((s) => s.id);
  return new Set(ids).size === ids.length;
}
