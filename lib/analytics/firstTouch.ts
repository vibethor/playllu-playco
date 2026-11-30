/**
 * HOW A PLAYER FIRST FOUND US (tracking audit, 30 Nov 2026).
 *
 * GA4 knows the source of a visit, but it cannot be joined to a player row from
 * the admin, and about a quarter of players never reach GA4 at all. So the app
 * keeps its own note: the tags, landing page and referrer of the first page of
 * a visit, written to the player once at sign-up
 * (`record_my_first_source`, first touch wins).
 *
 * ONLY WITH ANALYTICS CONSENT. The note waits in `localStorage` between the
 * first visit and the sign-up, which may be days apart. That is storage on the
 * visitor's device for measurement, so it follows the same choice as GA4: no
 * analytics consent, no note, and that player's source stays empty.
 *
 * This file is the pure part: what a page address says, and reading the stored
 * value back safely. `components/analytics/FirstTouch.tsx` does the storing.
 */

export interface FirstTouch {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  /** The first page of the visit, path only. */
  landingPath: string;
  /** The other site that linked here, when the browser said. Never our own host. */
  referrerHost: string | null;
}

/** Where the note waits between the first visit and the sign-up. */
export const FIRST_TOUCH_STORAGE_KEY = "playco-first-touch";

function hostOf(address: string): string | null {
  try {
    return new URL(address).host || null;
  } catch {
    return null;
  }
}

/** What the first page of a visit says about its source; null when `pageUrl` does not parse. */
export function firstTouchFrom(pageUrl: string, referrer: string): FirstTouch | null {
  let page: URL;
  try {
    page = new URL(pageUrl);
  } catch {
    return null;
  }

  const tag = (name: string): string | null => page.searchParams.get(name)?.trim() || null;
  const referrerHost = hostOf(referrer);

  return {
    source: tag("utm_source"),
    medium: tag("utm_medium"),
    campaign: tag("utm_campaign"),
    content: tag("utm_content"),
    landingPath: page.pathname,
    referrerHost: referrerHost === page.host ? null : referrerHost,
  };
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isFirstTouch(value: unknown): value is FirstTouch {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    isTextOrNull(candidate.source) &&
    isTextOrNull(candidate.medium) &&
    isTextOrNull(candidate.campaign) &&
    isTextOrNull(candidate.content) &&
    typeof candidate.landingPath === "string" &&
    isTextOrNull(candidate.referrerHost)
  );
}

/**
 * The stored note, or null. `localStorage` is writable by anything running on
 * the page, so the value is checked field by field before it is trusted; the
 * database function tidies and limits it again.
 */
export function parseFirstTouch(raw: string | null): FirstTouch | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isFirstTouch(value)) return null;
  return {
    source: value.source,
    medium: value.medium,
    campaign: value.campaign,
    content: value.content,
    landingPath: value.landingPath,
    referrerHost: value.referrerHost,
  };
}
