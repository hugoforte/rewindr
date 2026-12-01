import {
  createGame,
  currentPlayer,
  DEFAULT_TARGET,
  isCorrectPlacement,
  MAX_PLAYERS,
  MAX_TARGET,
  MIN_TARGET,
  reduce,
  type Action,
  type GameState,
  type Player,
  type Song,
} from '../game';
import { findPack, packs } from '../packs';
import { h } from './dom';
import { trackUri, trackUrl } from './spotify';
import { loadGame, loadNames, saveGame, saveNames } from './storage';

/** A saved game this recent is resumed straight away; an older one waits behind "Continue". */
const RESUME_WITHIN_MS = 6 * 60 * 60 * 1000;

type View = 'home' | 'rules' | 'setup' | 'deal' | 'play';

interface Draft {
  names: string[];
  target: number;
  packId: string;
}

interface Ui {
  view: View;
  game: GameState | null;
  /** While listening: false on the "play the song" step, true on the "place it" step. */
  placing: boolean;
  gap: number | null;
  draft: Draft;
  error: string | null;
}

function gapLabel(timeline: readonly Song[], gap: number): string {
  const left = timeline[gap - 1];
  const right = timeline[gap];
  if (!left && !right) return 'Anywhere';
  if (!left) return `Before ${right!.year}`;
  if (!right) return `After ${left.year}`;
  return left.year === right.year ? `Also ${left.year}` : `Between ${left.year} and ${right.year}`;
}

function rightGap(timeline: readonly Song[], year: number): number {
  for (let gap = 0; gap <= timeline.length; gap++) {
    if (isCorrectPlacement(timeline, gap, year)) return gap;
  }
  throw new Error(`no gap fits ${year}; the timeline is out of order`);
}

function songCard(song: Song, extra = ''): HTMLElement {
  return h(
    'li',
    { class: `card ${extra}`.trim() },
    h('span', { class: 'card-year' }, song.year),
    h('span', { class: 'card-title' }, song.title),
    h('span', { class: 'card-artist' }, song.artist),
  );
}

export class App {
  private ui: Ui;

  constructor(private readonly root: HTMLElement) {
    const names = loadNames();
    const saved = loadGame();
    const resume =
      saved !== null &&
      saved.game.phase !== 'over' &&
      Date.now() - saved.savedAt < RESUME_WITHIN_MS;
    this.ui = {
      view: resume ? (saved.dealt ? 'play' : 'deal') : 'home',
      game: saved?.game ?? null,
      placing: false,
      gap: null,
      draft: {
        names: names.length ? names : ['', ''],
        target: DEFAULT_TARGET,
        packId: packs[0]!.id,
      },
      error: null,
    };
  }

  start(): void {
    this.render();
  }

  private set(patch: Partial<Ui>): void {
    this.ui = { ...this.ui, ...patch };
    const { game, view } = this.ui;
    if (game && (view === 'deal' || view === 'play')) {
      saveGame(
        game.phase === 'over' ? null : { game, dealt: view === 'play', savedAt: Date.now() },
      );
    }
    this.render();
    window.scrollTo({ top: 0 });
  }

  private act(action: Action): void {
    this.set({ game: reduce(this.ui.game!, action), placing: false, gap: null });
  }

  private render(): void {
    const view = {
      home: () => this.home(),
      rules: () => this.rules(),
      setup: () => this.setup(),
      deal: () => this.deal(),
      play: () => this.play(),
    }[this.ui.view]();
    this.root.replaceChildren(view);
    this.root.querySelector<HTMLElement>('[data-focus]')?.focus();
  }

  // Screens

  private home(): HTMLElement {
    const canContinue = this.ui.game !== null && this.ui.game.phase !== 'over';
    return h(
      'section',
      { class: 'screen home' },
      h('img', { class: 'logo', src: './icons/icon-192.png', alt: '', width: 96, height: 96 }),
      h('h1', null, 'rewindr'),
      h('p', { class: 'tagline' }, 'Hear a song. Guess when it came out. Build your timeline.'),
      h(
        'div',
        { class: 'stack' },
        canContinue &&
          h(
            'button',
            { class: 'primary', onClick: () => this.set({ view: 'play' }) },
            'Continue game',
          ),
        h(
          'button',
          {
            class: canContinue ? '' : 'primary',
            onClick: () => this.set({ view: 'setup', error: null }),
          },
          'New game',
        ),
        h('button', { onClick: () => this.set({ view: 'rules' }) }, 'How to play'),
      ),
      h(
        'p',
        { class: 'fineprint' },
        'Free and open source. Songs play in your own Spotify app. Not affiliated with Spotify.',
      ),
    );
  }

  private rules(): HTMLElement {
    return h(
      'section',
      { class: 'screen rules' },
      h('h1', null, 'How to play'),
      h(
        'ol',
        null,
        h('li', null, 'Everyone starts with one song on their timeline, year showing.'),
        h(
          'li',
          null,
          'On your turn, hand the phone to someone else: the DJ. The DJ taps ',
          h('strong', null, 'Play on Spotify'),
          ' and keeps the screen away from you, because Spotify shows the title.',
        ),
        h(
          'li',
          null,
          'Listen, then decide where the song goes on your timeline: before, between or after the songs you have.',
        ),
        h(
          'li',
          null,
          'Lock it in. If the year fits, the song joins your timeline. If not, it is gone.',
        ),
        h(
          'li',
          null,
          'The first player whose timeline reaches the target wins. The starting song counts.',
        ),
      ),
      h('h2', null, 'Good to know'),
      h(
        'ul',
        null,
        h(
          'li',
          null,
          'A song’s year is the year it was first released, on an album or a single, whichever came first.',
        ),
        h('li', null, 'Two songs from the same year can go either way round.'),
        h('li', null, 'Song will not play? Skip it. Nobody loses anything and you get another.'),
        h(
          'li',
          null,
          'Spotify Premium plays the exact song. The free tier on a phone may shuffle instead.',
        ),
        h(
          'li',
          null,
          'Playing on a TV or speaker? Start the song, then send it there with Spotify Connect.',
        ),
      ),
      h(
        'button',
        {
          class: 'primary',
          onClick: () =>
            this.set({ view: this.ui.game && this.ui.game.phase !== 'over' ? 'play' : 'home' }),
        },
        'Back',
      ),
    );
  }

  private setup(): HTMLElement {
    const { draft } = this.ui;
    const updateName = (i: number) => (event: Event) => {
      draft.names[i] = (event.target as HTMLInputElement).value;
    };
    const setDraft = (patch: Partial<Draft>) =>
      this.set({ draft: { ...draft, ...patch }, error: null });
    const startGame = (event: SubmitEvent) => {
      event.preventDefault();
      const names = draft.names.map((n) => n.trim()).filter(Boolean);
      try {
        const game = createGame({
          playerNames: names,
          target: draft.target,
          songs: findPack(draft.packId).songs,
          random: Math.random,
        });
        saveNames(names);
        this.set({
          view: 'deal',
          game,
          placing: false,
          gap: null,
          error: null,
          draft: { ...draft, names },
        });
      } catch (error) {
        this.set({ error: error instanceof Error ? error.message : String(error) });
      }
    };

    return h(
      'form',
      { class: 'screen setup', onSubmit: startGame },
      h('h1', null, 'New game'),
      h('h2', null, 'Players'),
      h(
        'ol',
        { class: 'players' },
        ...draft.names.map((name, i) =>
          h(
            'li',
            null,
            h('input', {
              type: 'text',
              value: name,
              placeholder: `Player ${i + 1}`,
              maxlength: 24,
              autocomplete: 'off',
              autocapitalize: 'words',
              'aria-label': `Player ${i + 1} name`,
              onInput: updateName(i),
              'data-focus': i === draft.names.length - 1 && name === '' && i > 1 ? true : undefined,
            }),
            h(
              'button',
              {
                type: 'button',
                class: 'icon',
                'aria-label': `Remove player ${i + 1}`,
                disabled: draft.names.length <= 1,
                onClick: () => setDraft({ names: draft.names.filter((_, j) => j !== i) }),
              },
              '✕',
            ),
          ),
        ),
      ),
      draft.names.length < MAX_PLAYERS &&
        h(
          'button',
          { type: 'button', onClick: () => setDraft({ names: [...draft.names, ''] }) },
          'Add player',
        ),
      h('h2', null, 'Songs to win'),
      h(
        'div',
        { class: 'stepper' },
        h(
          'button',
          {
            type: 'button',
            class: 'icon',
            'aria-label': 'Fewer songs to win',
            disabled: draft.target <= MIN_TARGET,
            onClick: () => setDraft({ target: draft.target - 1 }),
          },
          '−',
        ),
        h('output', { 'aria-live': 'polite' }, draft.target),
        h(
          'button',
          {
            type: 'button',
            class: 'icon',
            'aria-label': 'More songs to win',
            disabled: draft.target >= MAX_TARGET,
            onClick: () => setDraft({ target: draft.target + 1 }),
          },
          '+',
        ),
      ),
      packs.length > 1 &&
        h(
          'label',
          null,
          'Song pack ',
          h(
            'select',
            { onChange: (e: Event) => setDraft({ packId: (e.target as HTMLSelectElement).value }) },
            ...packs.map((p) =>
              h('option', { value: p.id, selected: p.id === draft.packId }, p.name),
            ),
          ),
        ),
      h(
        'p',
        { class: 'fineprint' },
        `${findPack(draft.packId).name}: ${findPack(draft.packId).songs.length} songs.`,
      ),
      this.ui.error && h('p', { class: 'error', role: 'alert' }, this.ui.error),
      h(
        'div',
        { class: 'stack' },
        h('button', { type: 'submit', class: 'primary' }, 'Deal the starting songs'),
        h(
          'button',
          { type: 'button', onClick: () => this.set({ view: 'home', error: null }) },
          'Cancel',
        ),
      ),
    );
  }

  private deal(): HTMLElement {
    const game = this.ui.game!;
    return h(
      'section',
      { class: 'screen deal' },
      h('h1', null, 'Starting songs'),
      h('p', null, 'Everyone starts with one song, year showing.'),
      h(
        'ul',
        { class: 'deal-list' },
        ...game.players.map((p) =>
          h(
            'li',
            null,
            h('span', { class: 'who' }, p.name),
            h('ol', { class: 'timeline' }, songCard(p.timeline[0]!)),
          ),
        ),
      ),
      h(
        'button',
        { class: 'primary', onClick: () => this.set({ view: 'play' }) },
        `Start: ${currentPlayer(game).name} goes first`,
      ),
    );
  }

  private play(): HTMLElement {
    const game = this.ui.game!;
    const body =
      game.phase === 'over'
        ? this.over(game)
        : game.phase === 'revealed'
          ? this.reveal(game)
          : this.ui.placing
            ? this.place(game)
            : this.listen(game);
    return h('section', { class: 'screen play' }, this.scoreboard(game), body);
  }

  private scoreboard(game: GameState): HTMLElement {
    const endGame = () => {
      if (window.confirm('End this game? It cannot be resumed.')) {
        saveGame(null);
        this.set({ view: 'home', game: null });
      }
    };
    return h(
      'header',
      { class: 'scoreboard' },
      h(
        'ul',
        { 'aria-label': `Scores, ${game.target} to win` },
        ...game.players.map((p, i) =>
          h(
            'li',
            { class: i === game.seat && game.phase !== 'over' ? 'active' : '' },
            h('span', { class: 'who' }, p.name),
            h('span', { class: 'score' }, `${p.timeline.length}/${game.target}`),
          ),
        ),
      ),
      game.phase !== 'over' &&
        h(
          'div',
          { class: 'header-actions' },
          h('button', { class: 'link', onClick: () => this.set({ view: 'rules' }) }, 'How to play'),
          h('button', { class: 'link', onClick: endGame }, 'End game'),
        ),
    );
  }

  private listen(game: GameState): HTMLElement {
    // Only the track id reaches the page here; title, artist and year stay in the state.
    const player = currentPlayer(game);
    const id = game.current!.spotify;
    return h(
      'div',
      { class: 'turn' },
      h('h1', null, `${player.name}’s turn`),
      h(
        'p',
        null,
        `Hand the phone to the DJ: anyone but ${player.name}. DJ, tap Play and keep the screen hidden.`,
      ),
      h(
        'a',
        {
          class: 'button primary play',
          href: trackUrl(id),
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        '▶ Play on Spotify',
      ),
      h(
        'p',
        { class: 'fineprint' },
        'Spotify app not opening? ',
        h('a', { href: trackUri(id) }, 'Try the app link'),
        '.',
      ),
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          { class: 'primary', onClick: () => this.set({ placing: true, gap: null }) },
          'Heard it: place it',
        ),
        h('button', { onClick: () => this.act({ type: 'skip' }) }, 'Skip this song'),
      ),
    );
  }

  private place(game: GameState): HTMLElement {
    const player = currentPlayer(game);
    const items: HTMLElement[] = [];
    const gapButton = (gap: number) =>
      h(
        'li',
        { class: 'gap' },
        h(
          'button',
          {
            class: this.ui.gap === gap ? 'gap-button selected' : 'gap-button',
            'aria-pressed': this.ui.gap === gap ? 'true' : 'false',
            onClick: () => this.set({ gap }),
          },
          this.ui.gap === gap
            ? `Here: ${gapLabel(player.timeline, gap)}`
            : gapLabel(player.timeline, gap),
        ),
      );
    player.timeline.forEach((song, i) => {
      items.push(gapButton(i), songCard(song));
    });
    items.push(gapButton(player.timeline.length));
    return h(
      'div',
      { class: 'turn' },
      h('h1', null, `Where does it go, ${player.name}?`),
      h('p', null, 'Oldest at the top. Tap the gap where the song belongs.'),
      h('ol', { class: 'timeline placing' }, ...items),
      h(
        'div',
        { class: 'sticky stack' },
        h(
          'button',
          {
            class: 'primary',
            disabled: this.ui.gap === null,
            onClick: () => this.act({ type: 'place', gap: this.ui.gap! }),
          },
          'Lock it in',
        ),
        h('button', { onClick: () => this.set({ placing: false, gap: null }) }, 'Back to the song'),
      ),
    );
  }

  private reveal(game: GameState): HTMLElement {
    const player: Player = game.players[game.seat]!;
    const song = game.current!;
    const { gap, correct } = game.result!;
    const won = game.winners.length > 0;
    const next = game.players[(game.seat + 1) % game.players.length]!;
    let verdict: HTMLElement;
    let timeline: HTMLElement;
    if (correct) {
      verdict = h(
        'p',
        { class: 'verdict right' },
        won ? `${player.name} wins!` : 'Right! It stays on the timeline.',
      );
      timeline = h(
        'ol',
        { class: 'timeline' },
        ...player.timeline.map((s) => songCard(s, s.id === song.id ? 'new' : '')),
      );
    } else {
      const belongs = rightGap(player.timeline, song.year);
      verdict = h(
        'p',
        { class: 'verdict wrong' },
        `Not quite. You said ${gapLabel(player.timeline, gap).toLowerCase()}; it belongs ${gapLabel(player.timeline, belongs).toLowerCase()}.`,
      );
      const cards = player.timeline.map((s) => songCard(s));
      cards.splice(belongs, 0, songCard(song, 'missed'));
      timeline = h('ol', { class: 'timeline' }, ...cards);
    }
    return h(
      'div',
      { class: 'turn' },
      h('p', { class: 'eyebrow' }, 'The song was'),
      h(
        'div',
        { class: 'reveal' },
        h('span', { class: 'reveal-year' }, song.year),
        h('span', { class: 'reveal-title' }, song.title),
        h('span', { class: 'reveal-artist' }, song.artist),
      ),
      verdict,
      h('h2', null, `${player.name}’s timeline`),
      timeline,
      h(
        'div',
        { class: 'sticky stack' },
        h(
          'button',
          { class: 'primary', 'data-focus': true, onClick: () => this.act({ type: 'next' }) },
          won ? 'See the final timelines' : `Next: ${next.name}`,
        ),
      ),
    );
  }

  private over(game: GameState): HTMLElement {
    const names = game.winners.map((i) => game.players[i]!.name);
    const headline =
      names.length === 1
        ? `${names[0]} wins!`
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} share the win!`;
    const why =
      game.endReason === 'deck-empty'
        ? 'The songs ran out, so the longest timeline wins.'
        : `First to ${game.target} songs.`;
    return h(
      'div',
      { class: 'turn' },
      h('h1', { class: 'winner' }, headline),
      h('p', null, why),
      ...game.players.map((p) =>
        h(
          'section',
          { class: 'final' },
          h('h2', null, `${p.name}: ${p.timeline.length}`),
          h('ol', { class: 'timeline' }, ...p.timeline.map((s) => songCard(s))),
        ),
      ),
      h(
        'div',
        { class: 'stack' },
        h(
          'button',
          { class: 'primary', onClick: () => this.set({ view: 'setup', game: null, error: null }) },
          'New game',
        ),
        h('button', { onClick: () => this.set({ view: 'home', game: null }) }, 'Home'),
      ),
    );
  }
}
