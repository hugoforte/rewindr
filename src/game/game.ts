import { shuffle, type Random } from './random';
import { insertAt, isCorrectPlacement } from './timeline';
import type { Action, GameState, Player, Song } from './types';

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 10;
export const MAX_NAME_LENGTH = 24;
export const MIN_TARGET = 2;
export const MAX_TARGET = 20;
export const DEFAULT_TARGET = 10;

export interface NewGame {
  playerNames: readonly string[];
  /** Timeline length that wins, the starting song included. */
  target: number;
  songs: readonly Song[];
  random: Random;
}

function checkNames(raw: readonly string[]): string[] {
  if (raw.length < MIN_PLAYERS) throw new Error(`a game needs at least ${MIN_PLAYERS} player`);
  if (raw.length > MAX_PLAYERS) throw new Error(`a game has at most ${MAX_PLAYERS} players`);
  const seen = new Set<string>();
  return raw.map((name, i) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error(`player ${i + 1} has no name`);
    if (trimmed.length > MAX_NAME_LENGTH) {
      throw new Error(`"${trimmed}" is longer than ${MAX_NAME_LENGTH} characters`);
    }
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) throw new Error(`the name "${trimmed}" is taken`);
    seen.add(key);
    return trimmed;
  });
}

export function createGame({ playerNames, target, songs, random }: NewGame): GameState {
  const names = checkNames(playerNames);
  if (!Number.isInteger(target) || target < MIN_TARGET || target > MAX_TARGET) {
    throw new Error(
      `target must be a whole number from ${MIN_TARGET} to ${MAX_TARGET}, got ${target}`,
    );
  }
  const ids = new Set<string>();
  for (const song of songs) {
    if (ids.has(song.id)) throw new Error(`the pack has song ${song.id} twice`);
    ids.add(song.id);
  }
  const needed = names.length + 1;
  if (songs.length < needed) {
    throw new Error(
      `${names.length} players needs at least ${needed} songs, the pack has ${songs.length}`,
    );
  }

  const deck = shuffle(songs, random);
  const players: Player[] = names.map((name) => ({ name, timeline: [deck.shift()!] }));
  const seat = Math.floor(random() * players.length);
  const current = deck.shift()!;
  return {
    schema: 1,
    target,
    players,
    deck,
    discarded: [],
    seat,
    phase: 'listening',
    current,
    result: null,
    winners: [],
    endReason: null,
  };
}

export function currentPlayer(state: GameState): Player {
  return state.players[state.seat]!;
}

/** Ends the game on an empty deck: the longest timelines share the win. */
function endWithEmptyDeck(state: GameState): GameState {
  const longest = Math.max(...state.players.map((p) => p.timeline.length));
  return {
    ...state,
    phase: 'over',
    current: null,
    result: null,
    winners: state.players.flatMap((p, i) => (p.timeline.length === longest ? [i] : [])),
    endReason: 'deck-empty',
  };
}

/** Draws the next song for `seat`, or ends the game when the deck is empty. */
function draw(state: GameState, seat: number): GameState {
  const [next, ...rest] = state.deck;
  if (!next) return endWithEmptyDeck({ ...state, seat });
  return { ...state, seat, deck: rest, current: next, phase: 'listening', result: null };
}

function place(state: GameState, gap: number): GameState {
  const song = state.current!;
  const player = currentPlayer(state);
  const correct = isCorrectPlacement(player.timeline, gap, song.year);
  const result = { gap, correct };
  if (!correct) {
    return { ...state, phase: 'revealed', result, discarded: [...state.discarded, song] };
  }
  const timeline = insertAt(player.timeline, gap, song);
  const players = state.players.map((p, i) => (i === state.seat ? { ...p, timeline } : p));
  const won = timeline.length >= state.target;
  return {
    ...state,
    players,
    phase: 'revealed',
    result,
    winners: won ? [state.seat] : [],
    endReason: won ? 'target' : null,
  };
}

/** Applies one action and returns the new state; the state passed in is never changed. */
export function reduce(state: GameState, action: Action): GameState {
  if (state.phase === 'over') throw new Error(`the game is over; cannot ${action.type}`);
  switch (action.type) {
    case 'place':
      if (state.phase !== 'listening') throw new Error(`cannot place while ${state.phase}`);
      return place(state, action.gap);
    case 'skip':
      if (state.phase !== 'listening') throw new Error(`cannot skip while ${state.phase}`);
      return draw({ ...state, discarded: [...state.discarded, state.current!] }, state.seat);
    case 'next':
      if (state.phase !== 'revealed') {
        throw new Error(`cannot go to the next turn while ${state.phase}`);
      }
      if (state.winners.length) return { ...state, phase: 'over', current: null, result: null };
      return draw(state, (state.seat + 1) % state.players.length);
  }
}
