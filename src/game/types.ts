/** A song as it appears in a pack. `year` is the year of first release, album or single. */
export interface Song {
  id: string;
  title: string;
  artist: string;
  year: number;
  /** Spotify track id: the 22 characters after `open.spotify.com/track/`. */
  spotify: string;
  /** Where the year was checked, for anyone who wants to dispute it. */
  yearSource: string;
}

export interface Pack {
  format: 'rewindr-pack';
  version: 1;
  id: string;
  name: string;
  /** SPDX id of the license the pack's data is under. */
  license: string;
  songs: Song[];
}

export interface Player {
  name: string;
  /** Kept in year order. */
  timeline: Song[];
}

export type Phase = 'listening' | 'revealed' | 'over';

export interface PlacementResult {
  gap: number;
  correct: boolean;
}

export interface GameState {
  schema: 1;
  target: number;
  players: Player[];
  /** Songs not drawn yet; the next draw is `deck[0]`. */
  deck: Song[];
  /** Songs drawn and lost: placed wrong or skipped. */
  discarded: Song[];
  /** Seat index of the player whose turn it is. */
  seat: number;
  phase: Phase;
  /** The song in play while listening or revealed; null once the game is over. */
  current: Song | null;
  /** How the current song was placed; set only while revealed. */
  result: PlacementResult | null;
  /** Seat indexes of the winners, set as soon as the game is decided. */
  winners: number[];
  endReason: 'target' | 'deck-empty' | null;
}

export type Action = { type: 'place'; gap: number } | { type: 'skip' } | { type: 'next' };
