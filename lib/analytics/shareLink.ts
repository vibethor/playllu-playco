/**
 * THE LINK A PLAYER SHARES (tracking audit, 30 Nov 2026).
 *
 * The share controls used to hand out the bare game address. A visit that
 * arrives from a link pasted into WhatsApp carries no referrer, so GA4 and HQ
 * filed every one of them under "Direct": 79% of all sessions in the first two
 * weeks.
 *
 * A SHORT SUFFIX, NOT A QUERY FULL OF TAGS. The address is read by people, in
 * a group chat: `…/game/12/wa` reads like a link to a game, where
 * `…/game/12?utm_source=whatsapp&utm_medium=share&…` reads like an advert. The
 * same reasoning as `shortLinks.ts`. `next.config.ts` redirects the suffix to
 * the game with the tags, so GA4 and HQ attribute the visit to the control it
 * came from.
 *
 * The campaign names no place and no sport on purpose (CLAUDE.md §1.4): a share
 * is a share in every city. Which game was shared is already in the path.
 *
 * No imports: `next.config.ts` reads this file at build time, where the `@/`
 * alias does not exist.
 */

/** The share controls on a game. */
export type ShareChannel = "whatsapp" | "copy";

type ChannelTags = {
  /** The last path segment of the shared address. Must not be a page under `/game/[id]` (a test checks). */
  suffix: string;
  /** `utm_source` once the redirect has run. */
  source: string;
};

const SHARE_CHANNELS: Record<ShareChannel, ChannelTags> = {
  whatsapp: { suffix: "wa", source: "whatsapp" },
  copy: { suffix: "link", source: "copy_link" },
};

const SHARE_MEDIUM = "share";
const SHARE_CAMPAIGN = "player_share";

/** `/game/<number or id>`, the only page that has share controls. */
const GAME_PATH = /^\/game\/[^/]+$/;

/**
 * The address a share control hands out for `gameUrl`.
 *
 * Anything that is not a game page, or does not parse, comes back as it was: a
 * share link without attribution is better than a broken one.
 */
export function shareLinkUrl(gameUrl: string, channel: ShareChannel): string {
  let parsed: URL;
  try {
    parsed = new URL(gameUrl);
  } catch {
    return gameUrl;
  }

  const gamePath = parsed.pathname.replace(/\/$/, "");
  if (!GAME_PATH.test(gamePath)) return gameUrl;

  parsed.pathname = `${gamePath}/${SHARE_CHANNELS[channel].suffix}`;
  return parsed.toString();
}

/** Every suffix `shareLinkUrl` can produce. */
export function shareLinkSuffixes(): string[] {
  return Object.values(SHARE_CHANNELS).map((channel) => channel.suffix);
}

/**
 * The entries `next.config.ts` adds to `redirects()`. Temporary (307) for the
 * reason the marketing short links are: a phone caches a permanent redirect
 * for good.
 */
export function shareLinkRedirects() {
  return Object.values(SHARE_CHANNELS).map(({ suffix, source }) => {
    const tags = new URLSearchParams({
      utm_source: source,
      utm_medium: SHARE_MEDIUM,
      utm_campaign: SHARE_CAMPAIGN,
    });
    return {
      source: `/game/:id/${suffix}`,
      destination: `/game/:id?${tags.toString()}`,
      permanent: false,
    };
  });
}
