import { describe, expect, it } from 'vitest';
import { createGame, currentPlayer, reduce, type NewGame } from '../../src/game/game';
import { seededRandom } from '../../src/game/random';
import { isCorrectPlacement } from '../../src/game/timeline';
import type { GameState, Song } from '../../src/game/types';
import { song, songs } from './fixtures';

function newGame(overrides: Partial<NewGame> = {}): GameState {
  return createGame({
    playerNames: ['Ada', 'Bo', 'Cy'],
    target: 10,
    songs: songs(60),
    random: seededRandom(42),
    ...overrides,
  });
}

/** The gap where the current song belongs in the active player's timeline. */
function rightGap(state: GameState): number {
  const timeline = currentPlayer(state).timeline;
  const year = state.current!.year;
  for (let gap = 0; gap <= timeline.length; gap++) {
    if (isCorrectPlacement(timeline, gap, year)) return gap;
  }
  throw new Error('no correct gap');
}

/** A gap where the current song does not belong, or null when every gap is right. */
function wrongGap(state: GameState): number | null {
  const timeline = currentPlayer(state).timeline;
  const year = state.current!.year;
  for (let gap = 0; gap <= timeline.length; gap++) {
    if (!isCorrectPlacement(timeline, gap, year)) return gap;
  }
  return null;
}

/** Every song the game holds. A revealed song is already in a timeline or the discards. */
function allSongsIn(state: GameState): Song[] {
  return [
    ...state.players.flatMap((p) => p.timeline),
    ...state.discarded,
    ...state.deck,
    ...(state.phase === 'listening' ? [state.current!] : []),
  ];
}

describe('createGame', () => {
  it('deals one face-up starting song to each player and draws the first song', () => {
    const state = newGame();
    expect(state.players.map((p) => p.name)).toEqual(['Ada', 'Bo', 'Cy']);
    for (const p of state.players) expect(p.timeline).toHaveLength(1);
    expect(state.phase).toBe('listening');
    expect(state.current).not.toBeNull();
    expect(state.deck).toHaveLength(60 - 3 - 1);
    expect(state.discarded).toEqual([]);
  });

  it('never puts one song in two places', () => {
    const state = newGame();
    const ids = allSongsIn(state).map((s) => s.id);
    expect(new Set(ids).size).toBe(60);
    expect(ids).toHaveLength(60);
  });

  it('shuffles the deck, reproducibly for the same random source', () => {
    const a = newGame({ random: seededRandom(1) });
    const b = newGame({ random: seededRandom(1) });
    const c = newGame({ random: seededRandom(2) });
    expect(a).toEqual(b);
    expect(a.deck.map((s) => s.id)).not.toEqual(c.deck.map((s) => s.id));
    expect(a.deck.map((s) => s.id)).not.toEqual(
      songs(60)
        .slice(4)
        .map((s) => s.id),
    );
  });

  it('starts at a random seat', () => {
    const seats = new Set<number>();
    for (let seed = 0; seed < 40; seed++) seats.add(newGame({ random: seededRandom(seed) }).seat);
    expect([...seats].sort()).toEqual([0, 1, 2]);
  });

  it('trims player names', () => {
    expect(newGame({ playerNames: ['  Ada ', 'Bo'] }).players.map((p) => p.name)).toEqual([
      'Ada',
      'Bo',
    ]);
  });

  it('allows a single player', () => {
    expect(newGame({ playerNames: ['Solo'] }).players).toHaveLength(1);
  });

  it.each([
    [[], /at least 1 player/],
    [Array.from({ length: 11 }, (_, i) => `P${i}`), /at most 10 players/],
    [['Ada', ' '], /player 2 has no name/],
    [['Ada', 'ada '], /"ada" is taken/],
    [['A'.repeat(25)], /longer than 24/],
  ])('refuses players %j', (playerNames, message) => {
    expect(() => newGame({ playerNames })).toThrow(message);
  });

  it.each([1, 21, 2.5, Number.NaN])('refuses target %s', (target) => {
    expect(() => newGame({ target })).toThrow(/target must be a whole number from 2 to 20/);
  });

  it('refuses a deck too small to deal and draw', () => {
    expect(() => newGame({ songs: songs(3) })).toThrow(/needs at least 4 songs, the pack has 3/);
  });

  it('refuses duplicate song ids', () => {
    expect(() => newGame({ songs: [...songs(10), song('s0', 2000)] })).toThrow(/song s0 twice/);
  });
});

describe('placing a song', () => {
  it('keeps the song on a correct placement, in year order', () => {
    const before = newGame();
    const seat = before.seat;
    const played = before.current!;
    const after = reduce(before, { type: 'place', gap: rightGap(before) });
    expect(after.phase).toBe('revealed');
    expect(after.result).toEqual({ gap: rightGap(before), correct: true });
    const timeline = after.players[seat]!.timeline;
    expect(timeline).toHaveLength(2);
    expect(timeline).toContainEqual(played);
    expect(timeline.map((s) => s.year)).toEqual([...timeline.map((s) => s.year)].sort());
    expect(after.current).toEqual(played);
  });

  it('discards the song on a wrong placement and leaves the timeline alone', () => {
    let state = newGame();
    // Draw until the current song has a wrong gap (a one-card timeline always has one unless
    // the years are equal).
    while (wrongGap(state) === null) state = reduce(state, { type: 'skip' });
    const seat = state.seat;
    const timelineBefore = state.players[seat]!.timeline;
    const after = reduce(state, { type: 'place', gap: wrongGap(state)! });
    expect(after.result).toEqual({ gap: wrongGap(state), correct: false });
    expect(after.players[seat]!.timeline).toEqual(timelineBefore);
    expect(after.discarded).toContainEqual(state.current);
  });

  it('changes no other player', () => {
    const before = newGame();
    const after = reduce(before, { type: 'place', gap: rightGap(before) });
    before.players.forEach((p, i) => {
      if (i !== before.seat) expect(after.players[i]).toEqual(p);
    });
  });

  it('does not mutate the state it was given', () => {
    const before = newGame();
    const snapshot = structuredClone(before);
    reduce(before, { type: 'place', gap: 0 });
    expect(before).toEqual(snapshot);
  });

  it('refuses a placement once the song is revealed', () => {
    const state = reduce(newGame(), { type: 'place', gap: 0 });
    expect(() => reduce(state, { type: 'place', gap: 0 })).toThrow(/cannot place while revealed/);
  });

  it('refuses a gap outside the timeline', () => {
    expect(() => reduce(newGame(), { type: 'place', gap: 2 })).toThrow(/gap 2/);
  });
});

describe('turn order', () => {
  it('passes to the next seat, wrapping round, and draws a new song', () => {
    let state = newGame({ random: seededRandom(3) });
    const start = state.seat;
    const seen: number[] = [];
    for (let turn = 0; turn < 7; turn++) {
      seen.push(state.seat);
      const deckBefore = state.deck.length;
      state = reduce(state, { type: 'place', gap: 0 });
      if (state.winners.length) break;
      state = reduce(state, { type: 'next' });
      expect(state.phase).toBe('listening');
      expect(state.result).toBeNull();
      expect(state.deck).toHaveLength(deckBefore - 1);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => (start + i) % 3));
  });

  it('refuses next before the song is revealed', () => {
    expect(() => reduce(newGame(), { type: 'next' })).toThrow(/cannot go to the next turn/);
  });
});

describe('skipping a song', () => {
  it('discards it and draws another for the same player', () => {
    const before = newGame();
    const after = reduce(before, { type: 'skip' });
    expect(after.seat).toBe(before.seat);
    expect(after.phase).toBe('listening');
    expect(after.current).not.toEqual(before.current);
    expect(after.current).toEqual(before.deck[0]);
    expect(after.discarded).toEqual([before.current]);
    expect(after.players).toEqual(before.players);
  });

  it('refuses a skip once the song is revealed', () => {
    const state = reduce(newGame(), { type: 'place', gap: 0 });
    expect(() => reduce(state, { type: 'skip' })).toThrow(/cannot skip while revealed/);
  });
});

describe('winning', () => {
  it('ends the game when a correct placement reaches the target', () => {
    let state = newGame({ target: 2 });
    const seat = state.seat;
    state = reduce(state, { type: 'place', gap: rightGap(state) });
    expect(state.phase).toBe('revealed');
    expect(state.winners).toEqual([seat]);
    expect(state.endReason).toBe('target');
    state = reduce(state, { type: 'next' });
    expect(state.phase).toBe('over');
    expect(state.current).toBeNull();
    expect(() => reduce(state, { type: 'next' })).toThrow(/game is over/);
    expect(() => reduce(state, { type: 'skip' })).toThrow(/game is over/);
    expect(() => reduce(state, { type: 'place', gap: 0 })).toThrow(/game is over/);
  });

  it('does not end the game below the target', () => {
    const state = newGame({ target: 3 });
    const after = reduce(state, { type: 'place', gap: rightGap(state) });
    expect(after.winners).toEqual([]);
    expect(after.endReason).toBeNull();
  });

  it('ends the game when the deck runs out, with the longest timelines winning', () => {
    // 2 players, 5 songs: 2 dealt, 1 drawn, 2 left in the deck.
    let state = newGame({ playerNames: ['Ada', 'Bo'], songs: songs(5) });
    const first = state.seat;
    state = reduce(state, { type: 'place', gap: rightGap(state) }); // first player: 2 cards
    state = reduce(state, { type: 'next' });
    state = reduce(state, { type: 'skip' });
    state = reduce(state, { type: 'skip' }); // deck empty: nothing to draw
    expect(state.phase).toBe('over');
    expect(state.endReason).toBe('deck-empty');
    expect(state.winners).toEqual([first]);
  });

  it('shares the win between equal longest timelines when the deck runs out', () => {
    // 2 players, 3 songs: 2 dealt, 1 drawn, the deck already empty.
    let state = newGame({ playerNames: ['Ada', 'Bo'], songs: songs(3) });
    state = reduce(state, { type: 'skip' });
    expect(state.phase).toBe('over');
    expect(state.winners).toEqual([0, 1]);
  });
});

describe('a whole game', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('deals no song twice and loses none, seed %i', (seed) => {
    const pack = songs(80);
    const random = seededRandom(seed);
    let state = createGame({
      playerNames: ['Ada', 'Bo', 'Cy', 'Di'],
      target: 6,
      songs: pack,
      random,
    });
    const drawn = new Set<string>(state.players.map((p) => p.timeline[0]!.id));
    drawn.add(state.current!.id);
    let steps = 0;
    while (state.phase !== 'over') {
      const wasListening = state.phase === 'listening';
      if (state.phase === 'listening') {
        if (random() < 0.1) state = reduce(state, { type: 'skip' });
        else {
          const gap = Math.floor(random() * (currentPlayer(state).timeline.length + 1));
          state = reduce(state, { type: 'place', gap });
        }
      } else {
        state = reduce(state, { type: 'next' });
      }
      // A skip or a next that leaves the game listening has drawn a new song.
      const drewSong = state.phase === 'listening' && (wasListening || state.result === null);
      if (drewSong) {
        expect(drawn.has(state.current!.id)).toBe(false);
        drawn.add(state.current!.id);
      }
      const ids = allSongsIn(state).map((s) => s.id);
      expect(new Set(ids).size).toBe(pack.length);
      expect(ids).toHaveLength(pack.length);
      for (const p of state.players) {
        const years = p.timeline.map((s) => s.year);
        expect(years).toEqual([...years].sort((a, b) => a - b));
      }
      if (++steps > 1000) throw new Error('game did not end');
    }
    expect(state.winners.length).toBeGreaterThan(0);
  });

  it('never draws a song that was already drawn', () => {
    let state = newGame({ songs: songs(40), target: 20 });
    const drawn = [state.current!.id];
    while (state.phase !== 'over') {
      state = reduce(state, { type: 'skip' });
      if (state.current) drawn.push(state.current.id);
    }
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(drawn).toHaveLength(40 - 3);
  });
});
