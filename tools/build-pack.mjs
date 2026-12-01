#!/usr/bin/env node
// Builds src/packs/starter.json from tools/candidates.json, using open data only:
//
//   year        MusicBrainz (core data, CC0): the earliest first-release date among the artist's
//               studio recordings of the title; checked against Wikidata (CC0) P577 and the
//               curator's expected year.
//   Spotify id  Wikidata P2207 (Spotify track ID) and the ListenBrainz labs mapping from the
//               MusicBrainz recording to Spotify ids. Nothing here calls Spotify.
//
// Responses are cached in tools/.cache, so a rerun sends only what it has not asked before.
// MusicBrainz and ListenBrainz get one request a second. REWINDR_USER_AGENT must identify you as
// those services ask ("name/version ( contact-url-or-email )"); only --offline runs without it.
//
//   node tools/build-pack.mjs [--offline] [--per-decade 22]

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'tools', '.cache');
const args = process.argv.slice(2);
const offline = args.includes('--offline');
const perDecadeArg = args.indexOf('--per-decade');
const perDecade = perDecadeArg >= 0 ? Number(args[perDecadeArg + 1]) : 22;
const userAgent = process.env.REWINDR_USER_AGENT;
if (!userAgent && !offline) {
  // MusicBrainz asks every client to say who it is and how to reach them, and may block one that does not.
  console.error(
    'Set REWINDR_USER_AGENT to "name/version ( contact-url-or-email )" before fetching, or pass --offline to build from the cache.',
  );
  process.exit(1);
}

mkdirSync(cacheDir, { recursive: true });

const lastCall = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET or POST with a disk cache, one request a second per host, and retries on 429 and 5xx. */
async function fetchJson(url, { body, spacing = 1100 } = {}) {
  const key = createHash('sha256')
    .update(url + '\n' + (body ? JSON.stringify(body) : ''))
    .digest('hex');
  const file = join(cacheDir, key + '.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  if (offline) throw new Error(`--offline and no cached response for ${url}`);
  const host = new URL(url).host;
  for (let attempt = 0; attempt < 6; attempt++) {
    // Reserve the next slot for this host before waiting, so concurrent callers queue up.
    const slot = Math.max(Date.now(), (lastCall.get(host) ?? 0) + spacing);
    lastCall.set(host, slot);
    if (slot > Date.now()) await sleep(slot - Date.now());
    let res;
    try {
      res = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json, application/sparql-results+json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      // A dropped connection: wait and try again, like a 503.
      process.stderr.write(`  retrying ${host} after ${error.cause?.code ?? error.message}\n`);
      await sleep(2 ** attempt * 1000);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after')) || 2 ** attempt;
      await sleep(retryAfter * 1000);
      continue;
    }
    if (!res.ok)
      throw new Error(`${res.status} ${res.statusText} from ${url}: ${await res.text()}`);
    const json = await res.json();
    writeFileSync(file, JSON.stringify(json));
    return json;
  }
  throw new Error(`gave up on ${url} after repeated 429, 5xx or connection errors`);
}

const mb = (path) =>
  fetchJson(
    'https://musicbrainz.org/ws/2/' + path + (path.includes('?') ? '&' : '?') + 'fmt=json',
    {
      spacing: 1500,
    },
  );
const sparql = (q) =>
  fetchJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), {
    spacing: 1000,
  });

const normalize = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
const lucene = (s) => s.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1');
const slug = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// Versions that are not the original release of the song.
const NOT_ORIGINAL =
  /\b(live|demo|rehearsal|outtake|alternate|alt\.|take \d|early|session|bbc|remix|re-?record|karaoke|instrumental|a ?cappella|acoustic|unplugged|cover|orchestral|piano version|backing track)\b/i;

async function findArtist(name) {
  const res = await mb(`artist?query=${encodeURIComponent(`artist:"${lucene(name)}"`)}&limit=10`);
  // Only an exact name: the best fuzzy match for a renamed artist is often a tribute act.
  const best = res.artists
    .filter((a) => normalize(a.name) === normalize(name))
    .sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  const detail = await mb(`artist/${best.id}?inc=url-rels`);
  const wikidata = (detail.relations ?? [])
    .map((r) => r.url?.resource ?? '')
    .find((u) => u.includes('wikidata.org/wiki/Q'));
  return { mbid: best.id, name: best.name, qid: wikidata ? wikidata.split('/').pop() : null };
}

async function findRecordings(title, artistMbid) {
  const q = `recording:"${lucene(title)}" AND arid:${artistMbid}`;
  const out = [];
  // The search ranks exact titles first, so the first page holds the recordings that matter.
  for (let offset = 0; offset < 100; offset += 100) {
    const res = await mb(`recording?query=${encodeURIComponent(q)}&limit=100&offset=${offset}`);
    out.push(...res.recordings);
    if (offset + 100 >= res.count) break;
  }
  return out
    .filter((r) => normalize(r.title) === normalize(title))
    .filter((r) => !r.video && !NOT_ORIGINAL.test(r.disambiguation ?? ''))
    .filter((r) => /^\d{4}/.test(r['first-release-date'] ?? ''))
    .sort((a, b) => a['first-release-date'].localeCompare(b['first-release-date']));
}

async function findWikidata(title, artistQid) {
  if (!artistQid) return null;
  const res = await sparql(`
SELECT ?song ?date ?spotify WHERE {
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:api "EntitySearch"; wikibase:endpoint "www.wikidata.org";
                    mwapi:search ${JSON.stringify(title)}; mwapi:language "en".
    ?song wikibase:apiOutputItem mwapi:item.
  }
  ?song wdt:P175 wd:${artistQid} .
  OPTIONAL { ?song wdt:P577 ?date }
  OPTIONAL { ?song wdt:P2207 ?spotify }
}`);
  const rows = res.results.bindings;
  if (!rows.length) return null;
  const qid = rows[0].song.value.split('/').pop();
  const mine = rows.filter((r) => r.song.value.endsWith('/' + qid));
  const dates = mine
    .map((r) => r.date?.value)
    // An "unknown value" date comes back as a blank-node URI, not a date, and must not sort first.
    .filter((d) => typeof d === 'string' && /^\d{4}-/.test(d))
    .sort();
  const spotify = [...new Set(mine.map((r) => r.spotify?.value).filter(Boolean))];
  return { qid, date: dates[0] ?? null, spotify };
}

/** Spotify ids ListenBrainz maps to each recording, in the order the recordings were given. */
async function listenBrainzIds(recordingMbids) {
  if (!recordingMbids.length) return [];
  const res = await fetchJson('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', {
    body: recordingMbids.map((m) => ({ recording_mbid: m })),
  });
  const byMbid = new Map(res.map((r) => [r.recording_mbid, r.spotify_track_ids ?? []]));
  return [...new Set(recordingMbids.flatMap((m) => byMbid.get(m) ?? []))];
}

/** Spotify ids ListenBrainz matches to an artist, track and album name. */
async function listenBrainzIdsByName(artist, track, release) {
  const res = await fetchJson('https://labs.api.listenbrainz.org/spotify-id-from-metadata/json', {
    body: [{ artist_name: artist, track_name: track, release_name: release }],
  });
  return res.flatMap((r) => r.spotify_track_ids ?? []);
}

/** The title of the release a recording first came out on, from the search result. */
function firstReleaseTitle(recording) {
  const date = recording['first-release-date'];
  const releases = recording.releases ?? [];
  return (
    releases.find((r) => r.date === date) ??
    releases.find((r) => (r.date ?? '').startsWith(date.slice(0, 4)))
  )?.title;
}

const SPOTIFY_ID = /^[0-9A-Za-z]{22}$/;
const yearOf = (date) => (date ? Number(date.slice(0, 4)) : null);

async function resolve(c) {
  const artist = await findArtist(c.artistSearch ?? c.artist);
  if (!artist) return { c, problem: 'no MusicBrainz artist with exactly this name' };
  const recordings = await findRecordings(c.title, artist.mbid);
  if (!recordings.length) return { c, problem: `no dated studio recording by ${artist.name}` };
  const original = recordings[0];
  const wd = await findWikidata(c.title, artist.qid);

  const mbYear = yearOf(original['first-release-date']);
  const wdYear = yearOf(wd?.date);
  const votes = [mbYear, wdYear, c.expect].filter((y) => y !== null);
  const tally = new Map();
  for (const y of votes) tally.set(y, (tally.get(y) ?? 0) + 1);
  const [topYear, topCount] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  let year;
  let agreement;
  if (c.decision) {
    year = c.decision.year;
    agreement = 'decided';
  } else if (topCount === votes.length) {
    year = topYear;
    agreement = votes.length === 3 ? 'unanimous' : 'agree';
  } else if (topCount >= 2) {
    year = topYear;
    agreement = 'majority';
  } else {
    return {
      c,
      problem: `years disagree: MusicBrainz ${mbYear}, Wikidata ${wdYear}, expected ${c.expect}`,
    };
  }

  // Recordings released in the original year are the original and its same-year edits. Later
  // dated recordings of the title are mostly the same audio not yet merged on MusicBrainz, but
  // can be a re-recording, so they only count when Wikidata names the same Spotify track.
  const sameYear = recordings
    .filter((r) => yearOf(r['first-release-date']) === mbYear)
    .map((r) => r.id);
  const later = recordings
    .filter((r) => yearOf(r['first-release-date']) !== mbYear)
    .map((r) => r.id);
  const lbOriginal = await listenBrainzIds(sameYear.slice(0, 10));
  const lbLater = await listenBrainzIds(later.slice(0, 25));
  const release = firstReleaseTitle(original);
  const lbByName = release
    ? await listenBrainzIdsByName(c.artistSearch ?? c.artist, c.title, release)
    : [];
  const wdIds = (wd?.spotify ?? []).filter((id) => SPOTIFY_ID.test(id));
  const confirmed = wdIds.filter((id) => [...lbOriginal, ...lbByName, ...lbLater].includes(id));
  const originalOnAlbum = lbOriginal.filter((id) => lbByName.includes(id));
  let spotify;
  let idSource;
  if (confirmed.length) [spotify, idSource] = [confirmed[0], 'wikidata+listenbrainz'];
  else if (originalOnAlbum.length)
    [spotify, idSource] = [originalOnAlbum[0], 'listenbrainz recording+album'];
  else if (lbOriginal.length) [spotify, idSource] = [lbOriginal[0], 'listenbrainz recording'];
  else if (lbByName.length) [spotify, idSource] = [lbByName[0], 'listenbrainz album'];
  else return { c, problem: 'no Spotify track id from ListenBrainz, or Wikidata confirmed by it' };

  // When the earliest recording MusicBrainz has is years after the song came out, the original
  // recording was not found, and an id mapped from a later one may be a re-recording.
  if (Math.abs(mbYear - year) > 1 && idSource !== 'wikidata+listenbrainz') {
    return {
      c,
      problem: `MusicBrainz's earliest recording is from ${mbYear}, not ${year}; the Spotify id may be a re-recording`,
    };
  }

  const agreeing = [
    mbYear === year && 'MusicBrainz',
    wdYear === year && 'Wikidata',
    c.expect === year && 'curator',
    c.decision && `decided: ${c.decision.why}`,
  ].filter(Boolean);
  const yearSource = [
    `${year} per ${agreeing.join(', ')}`,
    `MusicBrainz recording ${original.id} first released ${original['first-release-date']}`,
    wd ? `Wikidata ${wd.qid}${wd.date ? ` published ${wd.date.slice(0, 10)}` : ''}` : null,
  ]
    .filter(Boolean)
    .join('; ');
  return {
    c,
    song: {
      id: slug(`${c.artist} ${c.title}`),
      title: c.title,
      artist: c.artist,
      year,
      spotify,
      yearSource,
    },
    agreement,
    idSource,
    mbYear,
    wdYear,
  };
}

const candidates = JSON.parse(readFileSync(join(root, 'tools', 'candidates.json'), 'utf8')).songs;
// A few songs at a time; fetchJson keeps each host at one request a second regardless.
const results = new Array(candidates.length);
let nextIndex = 0;
async function worker() {
  while (nextIndex < candidates.length) {
    const i = nextIndex++;
    const c = candidates[i];
    // A lookup that keeps failing drops this song only; rerun later and the cache fills the gap.
    const r = await resolve(c).catch((error) => ({
      c,
      problem: `lookup failed: ${error.message.slice(0, 120)}`,
    }));
    results[i] = r;
    const tag = r.problem ? `DROP  ${r.problem}` : `${r.song.year} ${r.agreement}/${r.idSource}`;
    process.stderr.write(`[${i + 1}/${candidates.length}] ${c.artist} - ${c.title}: ${tag}\n`);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);

// Balance the decades: keep the best-evidenced songs, at most `perDecade` from each.
const rank = (r) =>
  ({ unanimous: 0, decided: 0, agree: 1, majority: 2 })[r.agreement] * 3 +
  {
    'wikidata+listenbrainz': 0,
    'listenbrainz recording+album': 0,
    'listenbrainz recording': 1,
    'listenbrainz album': 2,
  }[r.idSource];
const kept = [];
const byDecade = new Map();
for (const r of results.filter((r) => r.song)) {
  const d = Math.floor(r.song.year / 10) * 10;
  byDecade.set(d, [...(byDecade.get(d) ?? []), r]);
}
for (const [, list] of [...byDecade.entries()].sort((a, b) => a[0] - b[0])) {
  const best = [...list].sort((a, b) => rank(a) - rank(b)).slice(0, perDecade);
  kept.push(...list.filter((r) => best.includes(r)));
}

const ids = new Set();
for (const r of kept) {
  if (ids.has(r.song.id)) throw new Error(`two songs make the id ${r.song.id}`);
  ids.add(r.song.id);
}

const pack = {
  format: 'rewindr-pack',
  version: 1,
  id: 'starter',
  name: 'Starter pack',
  license: 'CC0-1.0',
  songs: kept.map((r) => r.song),
};
writeFileSync(join(root, 'src', 'packs', 'starter.json'), JSON.stringify(pack, null, 2) + '\n');

const report = [
  `kept ${kept.length} of ${candidates.length} candidates`,
  ...[...byDecade.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(
      ([d, list]) =>
        `  ${d}s: ${kept.filter((r) => Math.floor(r.song.year / 10) * 10 === d).length} kept of ${list.length}`,
    ),
  'not unanimous (check these):',
  ...kept
    .filter((r) => r.agreement !== 'unanimous')
    .map(
      (r) =>
        `  ${r.song.year} ${r.c.artist} - ${r.c.title}: ${r.agreement}, MusicBrainz ${r.mbYear}, Wikidata ${r.wdYear}, expected ${r.c.expect}; id from ${r.idSource}`,
    ),
  'id from one source only:',
  ...kept
    .filter((r) => r.idSource !== 'wikidata+listenbrainz')
    .map((r) => `  ${r.c.artist} - ${r.c.title}: ${r.idSource}`),
  'dropped:',
  ...results.filter((r) => r.problem).map((r) => `  ${r.c.artist} - ${r.c.title}: ${r.problem}`),
];
console.log(report.join('\n'));
