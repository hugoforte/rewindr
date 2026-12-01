import { restoreGame, type GameState } from '../game';

const GAME_KEY = 'rewindr.game.v1';
const NAMES_KEY = 'rewindr.names.v1';

export interface SavedGame {
  game: GameState;
  /** The deal screen is shown once, before the first turn. */
  dealt: boolean;
  savedAt: number;
}

// Storage can be missing or refuse writes (private browsing, a full quota). The game still runs
// then; it just cannot resume after the page is reloaded.
function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`rewindr: could not save ${key}`, error);
  }
}

export function loadGame(): SavedGame | null {
  const saved = read(GAME_KEY);
  if (typeof saved !== 'object' || saved === null) return null;
  const { game, dealt, savedAt } = saved as Record<string, unknown>;
  const restored = restoreGame(game);
  if (!restored || typeof dealt !== 'boolean' || typeof savedAt !== 'number') return null;
  return { game: restored, dealt, savedAt };
}

export function saveGame(saved: SavedGame | null): void {
  write(GAME_KEY, saved);
}

export function loadNames(): string[] {
  const names = read(NAMES_KEY);
  return Array.isArray(names) && names.every((n) => typeof n === 'string') ? names : [];
}

export function saveNames(names: string[]): void {
  write(NAMES_KEY, names);
}
