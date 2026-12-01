# rewindr

A free, open source party game about music and time. Hear a song, guess when it came out, and place it on your own timeline. Get it right and the song stays; the first to build a timeline of 10 songs wins.

rewindr runs in the browser on one shared device: a phone passed around the table, or a laptop or TV. There is no server and no account. Songs play in your own Spotify app.

rewindr is not affiliated with, endorsed by or sponsored by Spotify. Spotify is a trademark of Spotify AB.

## How to play

1. Add the players and choose how many songs it takes to win (10 unless you change it).
2. Everyone gets one starting song on their timeline, year showing.
3. On your turn, hand the phone to someone else: the DJ. The DJ taps **Play on Spotify**, which opens the song in Spotify, and keeps the screen away from you, because Spotify shows the title.
4. Listen, then pick the gap in your timeline where the song belongs: before, between or after the songs you already have.
5. Lock it in. The title, artist and year are revealed. If the year fits, the song joins your timeline; if not, it is gone.
6. The turn passes to the next player. The first player whose timeline reaches the target wins. The starting song counts.

Rules worth knowing:

- A song's year is the year it was **first released**, on an album or a single, whichever came first. Remasters and compilations do not count.
- Two songs from the same year can go either way round.
- A song that will not play (not available in your country, say) can be skipped: nobody loses anything, and the same player gets another song.
- If the songs run out, the longest timeline wins.

Spotify Premium plays the exact song. On a phone, Spotify's free tier may shuffle instead. To play on a TV or speaker, start the song and send it there with Spotify Connect.

## Install it like an app

rewindr is a progressive web app, so it can sit on a home screen and work offline once loaded.

- **iPhone (Safari):** Share, then "Add to Home Screen".
- **Android (Chrome):** the menu, then "Install app" or "Add to Home screen".

From the home screen app, if tapping **Play on Spotify** opens a browser sheet instead of the Spotify app, use the "Try the app link" link below the button.

## Run it

You need Node.js 20 or newer.

```sh
npm install
npm run dev      # a dev server with live reload
npm run check    # formatting, types, tests and a production build
npm run build    # the static site, in dist/
npm run preview  # serve dist/ locally
```

`dist/` is a plain static site with relative paths, so it can be hosted anywhere:

- **GitHub Pages:** turn on Pages with "GitHub Actions" as the source, then run the "Deploy to GitHub Pages" workflow from the Actions tab. It runs only when started by hand.
- **Vercel:** import the repo; Vercel detects Vite and builds it with `npm run build`.

## How it is built

| Path         | What it is                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/game/`  | The rules: deck, timeline placement, turns, winning, song pack validation and saved-game checks. Plain TypeScript with no DOM or browser APIs, so a native app can reuse it. |
| `src/ui/`    | The screens, written against the DOM with no framework.                                                                                                                      |
| `src/packs/` | Song packs; `starter.json` is the one the game ships with.                                                                                                                   |
| `test/`      | Vitest tests for the rules and for the screens (in jsdom).                                                                                                                   |
| `tools/`     | Scripts that build the starter pack and draw the icons.                                                                                                                      |

The game in progress is saved to the browser's local storage after every move, so a reload, or the browser dropping the tab while Spotify plays, picks up where it left off.

Development dependencies, and why each is there: Vite (dev server and build), TypeScript, Vitest (tests), jsdom (a DOM for the screen tests) and Prettier (formatting). There are no runtime dependencies.

## Song packs

A pack is a JSON file:

```json
{
  "format": "rewindr-pack",
  "version": 1,
  "id": "starter",
  "name": "Starter pack",
  "license": "CC0-1.0",
  "songs": [
    {
      "id": "chuck-berry-johnny-b-goode",
      "title": "Johnny B. Goode",
      "artist": "Chuck Berry",
      "year": 1958,
      "spotify": "<the 22-character id from open.spotify.com/track/...>",
      "yearSource": "where the year was checked"
    }
  ]
}
```

`parsePack` in `src/game/pack.ts` validates a pack and lists every problem it finds. The game reads packs from `src/packs/index.ts`; loading your own pack from a file is planned, and uses the same format.

### The starter pack

The starter pack's songs were chosen by hand and checked with `tools/build-pack.mjs`, using open data only:

- **Release year:** the earliest release date of the artist's studio recording of the song on [MusicBrainz](https://musicbrainz.org), checked against the publication date on [Wikidata](https://www.wikidata.org) and the year the curator expected. Each song's `yearSource` names the MusicBrainz recording, and the Wikidata item it was checked against when one was found.
- **Spotify track id:** from the [ListenBrainz](https://listenbrainz.org) mapping of the MusicBrainz recording to Spotify tracks, preferring an id that Wikidata's "Spotify track ID" (P2207) also names. No Spotify API was used, and nothing was fetched from Spotify.

To rebuild it, edit `tools/candidates.json` and run `npm run build:pack`. The script waits a second between requests, caches every response in `tools/.cache/`, and identifies itself with the `REWINDR_USER_AGENT` environment variable, which it refuses to run without: set it to a name and a contact URL or email, as MusicBrainz and Wikimedia ask. `node tools/build-pack.mjs --offline` rebuilds from the cache alone and needs no User-Agent.

## Data sources and licenses

- **Code:** MIT, see [LICENSE](LICENSE).
- **The starter pack** (`src/packs/starter.json`): its facts (titles, artists, years, track ids) come from CC0 sources and are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
  - MusicBrainz core data is CC0 ([MusicBrainz data license](https://musicbrainz.org/doc/About/Data_License)). Only core data (titles, artists, release dates) is used, none of the CC BY-NC-SA supplementary data such as tags or ratings.
  - Wikidata's structured data is CC0 ([Wikidata licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)).
  - ListenBrainz is run by the MetaBrainz Foundation, whose [social contract](https://metabrainz.org/social-contract) treats factual data as public domain. Only the track ids are used.
- **Music:** none is included. Each song is a link to `open.spotify.com`; it plays in Spotify under Spotify's terms and the listener's own account.
- **Icons:** drawn by `tools/make-icons.mjs`, part of this repo, MIT.

## Spotify

rewindr only links to Spotify. It does not use the Spotify Web API, the Web Playback SDK, embeds or previews, and it never fetches anything from Spotify: Spotify's developer terms do not allow games built on those tools. The button is plain text ("Play on Spotify") with no Spotify logo, and nothing in rewindr suggests that Spotify endorses it.

## License

MIT. See [LICENSE](LICENSE).
