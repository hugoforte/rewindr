// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/ui/app';
import type { GameState } from '../../src/game';

let root: HTMLElement;

function mount(): void {
  root = document.createElement('main');
  document.body.replaceChildren(root);
  new App(root).start();
}

function button(text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent!.includes(text));
  if (!found) throw new Error(`no button "${text}" on: ${root.textContent}`);
  return found;
}

/** A tap a person makes after reading the screen: past the app's double-tap guard. */
function tap(el: HTMLElement): void {
  vi.setSystemTime(Date.now() + 1000);
  el.click();
}

function saved(): GameState {
  const raw = localStorage.getItem('rewindr.game.v1');
  if (!raw) throw new Error('no saved game');
  return (JSON.parse(raw) as { game: GameState }).game;
}

/** Whether the page gives this song away: as a card, a reveal, an attribute or the tab title. */
function shows(song: GameState['current'] & object): boolean {
  if (root.querySelector('.reveal')) return true;
  if (document.title.includes(song.title)) return true;
  const inAttribute = [...root.querySelectorAll('*')].some((el) =>
    [...el.attributes].some(
      (a) => a.value.includes(song.title) || a.value.includes(String(song.year)),
    ),
  );
  if (inAttribute) return true;
  return [...root.querySelectorAll('.card')].some(
    (card) =>
      card.querySelector('.card-title')!.textContent === song.title &&
      card.querySelector('.card-artist')!.textContent === song.artist,
  );
}

function startGame(names: string[], target: number): void {
  tap(button('New game'));
  while (root.querySelectorAll('.players input').length < names.length) tap(button('Add player'));
  const inputs = [...root.querySelectorAll<HTMLInputElement>('.players input')];
  names.forEach((name, i) => {
    inputs[i]!.value = name;
    inputs[i]!.dispatchEvent(new Event('input'));
  });
  while (Number(root.querySelector('.stepper output')!.textContent) > target) {
    root.querySelector<HTMLButtonElement>('[aria-label="Fewer songs to win"]')!.click();
  }
  root.querySelector('form')!.requestSubmit();
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  window.scrollTo = vi.fn();
  vi.spyOn(Math, 'random').mockImplementation(() => 0.3);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the app', () => {
  it('plays a whole game without showing a song before it is locked in', () => {
    mount();
    startGame(['Ada', 'Bo'], 3);
    expect(root.textContent).toContain('Starting songs');
    tap(button('goes first'));

    for (
      let turn = 0;
      turn < 200 &&
      !root.textContent!.includes('share the win') &&
      !root.textContent!.includes(' wins!');
      turn++
    ) {
      const song = saved().current!;
      // Listening: only the track id is on the page.
      expect(shows(song)).toBe(false);
      const link = root.querySelector<HTMLAnchorElement>('a.play-link')!;
      expect(link.href).toBe(`https://open.spotify.com/track/${song.spotify}`);

      tap(button('Heard it'));
      expect(shows(song)).toBe(false);
      expect(button('Lock it in').disabled).toBe(true);
      tap(root.querySelector<HTMLButtonElement>('.gap-button')!);
      tap(button('Lock it in'));

      // Revealed.
      expect(root.querySelector('.reveal-title')!.textContent).toBe(song.title);
      expect(root.querySelector('.reveal-year')!.textContent).toBe(String(song.year));
      const next = [...root.querySelectorAll('button')].find(
        (b) => b.textContent!.startsWith('Next:') || b.textContent!.includes('final timelines'),
      )!;
      tap(next);
    }

    expect(root.textContent).toMatch(/wins!|share the win/);
    expect(localStorage.getItem('rewindr.game.v1')).toBeNull();
    tap(button('New game'));
    expect(root.textContent).toContain('Players');
  });

  it('resumes a game in progress after a reload', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    tap(button('Heard it'));
    const before = saved();

    vi.setSystemTime(Date.now() + 5 * 60 * 60 * 1000);
    mount(); // a reload, as when the browser drops the tab while Spotify plays
    expect(root.textContent).toContain(`${before.players[before.seat]!.name}’s turn`);
    expect(saved()).toEqual(before);
  });

  it('goes home instead of resuming a save over six hours old', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));

    vi.setSystemTime(Date.now() + 7 * 60 * 60 * 1000);
    mount();
    expect(button('New game')).toBeTruthy();
    expect(root.textContent).not.toContain('’s turn');
  });

  it('skips a song without changing the score', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    const before = saved();
    tap(button('Skip it'));
    const after = saved();
    expect(after.current!.id).not.toBe(before.current!.id);
    expect(after.players).toEqual(before.players);
    expect(after.seat).toBe(before.seat);
  });

  it('ignores the second tap of a double tap that lands on the next screen', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    tap(button('Skip it'));
    const afterFirst = saved();
    button('Skip it').click(); // the same finger, a moment later, on the new song's Skip
    expect(saved().current!.id).toBe(afterFirst.current!.id);
  });

  it('scrolls to the top on a new screen, not on choosing a gap', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    tap(button('Heard it'));
    const scroll = vi.mocked(window.scrollTo);
    scroll.mockClear();
    tap(root.querySelector<HTMLButtonElement>('.gap-button')!);
    expect(scroll).not.toHaveBeenCalled();
    tap(button('Lock it in'));
    expect(scroll).toHaveBeenCalled();
  });

  it('still plays when storage refuses every write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    tap(button('Heard it'));
    tap(root.querySelector<HTMLButtonElement>('.gap-button')!);
    tap(button('Lock it in'));
    expect(root.querySelector('.reveal')).not.toBeNull();
  });

  it('goes home instead of resuming a damaged save', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    tap(button('goes first'));
    const raw = JSON.parse(localStorage.getItem('rewindr.game.v1')!);
    raw.game.deck.push(raw.game.deck[0]); // the same song twice
    localStorage.setItem('rewindr.game.v1', JSON.stringify(raw));

    mount();
    expect(button('New game')).toBeTruthy();
    expect(root.textContent).not.toContain('’s turn');
  });

  it('shows a readable error for a bad setup and does not start', () => {
    mount();
    startGame(['Ada', 'ada'], 10);
    expect(root.querySelector('.error')!.textContent).toContain('"ada" is taken');
    expect(localStorage.getItem('rewindr.game.v1')).toBeNull();
  });

  it('shows player names as text, never as HTML', () => {
    mount();
    startGame(['<img src=x onerror=alert(1)>', 'Bo'], 10);
    expect(root.querySelector('img[src="x"]')).toBeNull();
    expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
