// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

function saved(): GameState {
  const raw = localStorage.getItem('rewindr.game.v1');
  if (!raw) throw new Error('no saved game');
  return (JSON.parse(raw) as { game: GameState }).game;
}

/** Whether the page shows this song: as a card, or as a reveal. */
function shows(song: GameState['current'] & object): boolean {
  if (root.querySelector('.reveal')) return true;
  return [...root.querySelectorAll('.card')].some(
    (card) =>
      card.querySelector('.card-title')!.textContent === song.title &&
      card.querySelector('.card-artist')!.textContent === song.artist,
  );
}

function startGame(names: string[], target: number): void {
  button('New game').click();
  while (root.querySelectorAll('.players input').length < names.length)
    button('Add player').click();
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
  localStorage.clear();
  window.scrollTo = () => {};
  vi.spyOn(Math, 'random').mockImplementation(() => 0.3);
});

describe('the app', () => {
  it('plays a whole game without showing a song before it is locked in', () => {
    mount();
    startGame(['Ada', 'Bo'], 3);
    expect(root.textContent).toContain('Starting songs');
    button('goes first').click();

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
      const link = root.querySelector<HTMLAnchorElement>('a.play')!;
      expect(link.href).toBe(`https://open.spotify.com/track/${song.spotify}`);

      button('Heard it').click();
      expect(shows(song)).toBe(false);
      expect(button('Lock it in').disabled).toBe(true);
      root.querySelector<HTMLButtonElement>('.gap-button')!.click();
      button('Lock it in').click();

      // Revealed.
      expect(root.querySelector('.reveal-title')!.textContent).toBe(song.title);
      expect(root.querySelector('.reveal-year')!.textContent).toBe(String(song.year));
      const next = [...root.querySelectorAll('button')].find(
        (b) => b.textContent!.startsWith('Next:') || b.textContent!.includes('final timelines'),
      )!;
      next.click();
    }

    expect(root.textContent).toMatch(/wins!|share the win/);
    expect(localStorage.getItem('rewindr.game.v1')).toBeNull();
    button('New game').click();
    expect(root.textContent).toContain('Players');
  });

  it('resumes a game in progress after a reload', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    button('goes first').click();
    button('Heard it').click();
    const before = saved();

    mount(); // a reload, as when the browser drops the tab while Spotify plays
    expect(root.textContent).toContain(`${before.players[before.seat]!.name}’s turn`);
    expect(saved()).toEqual(before);
  });

  it('skips a song without changing the score', () => {
    mount();
    startGame(['Ada', 'Bo'], 10);
    button('goes first').click();
    const before = saved();
    button('Skip this song').click();
    const after = saved();
    expect(after.current!.id).not.toBe(before.current!.id);
    expect(after.players).toEqual(before.players);
    expect(after.seat).toBe(before.seat);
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
