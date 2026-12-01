// Links only: rewindr never calls a Spotify API. The https link is a Universal Link on iOS and a
// verified App Link on Android, so it opens the Spotify app when installed and the web player
// otherwise. The spotify: URI goes straight to the app, with no web fallback; it is offered as a
// second choice for home-screen web apps, where the https link may stay in an in-app browser.

export function trackUrl(trackId: string): string {
  return `https://open.spotify.com/track/${encodeURIComponent(trackId)}`;
}

export function trackUri(trackId: string): string {
  return `spotify:track:${encodeURIComponent(trackId)}`;
}
