/**
 * One short phrase for how a player first found us, for the admin player page.
 *
 * In order of how much each says: the tags of a tagged visit, then the site
 * that linked to us, then (for a visit with neither) the page it landed on.
 * Null when nothing was recorded, which is every player from before 30 Nov
 * 2026 and every player who declined analytics cookies.
 */
export interface FirstSourceFields {
  first_source: string | null;
  first_medium: string | null;
  first_referrer_host: string | null;
  first_landing_path: string | null;
}

export function firstSourceLabel(player: FirstSourceFields): string | null {
  if (player.first_source) {
    return player.first_medium ? `${player.first_source} / ${player.first_medium}` : player.first_source;
  }
  if (player.first_referrer_host) return player.first_referrer_host;
  if (player.first_landing_path) return `direct, landed on ${player.first_landing_path}`;
  return null;
}
