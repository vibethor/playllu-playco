import type { ResolveOutcome } from "@/lib/venues/mapsLink";

/**
 * WHAT A PASTED MAPS LINK SAVES AS (the owner, 30 Nov 2026: "I just added a
 * Cruzeiro venue and it doesn't save it").
 *
 * The link is a convenience, never a gate. When the server can read it, the pin
 * goes to `map_query` and the link to `map_url`. When it cannot (Google did not
 * answer, or answered with nothing we can parse) the link is still kept in
 * `map_url`, which is exactly what the players' "Open map" button opens first
 * (`venueMapsHref`), so they still land on Google's place card. Only the pin is
 * missing, and the admin is told so.
 *
 * It used to refuse the whole save instead, so the venue was lost with it.
 */

export interface MapField {
  /** Coordinates or a place name for `map_query`; null when the link was unread. */
  value: string | null;
  /** The link exactly as pasted, for `map_url`. */
  url: string;
  /** True when the link was saved without a readable location. */
  unread: boolean;
}

export function mapFieldFromOutcome(link: string, outcome: ResolveOutcome): MapField {
  if (outcome.ok) return { value: outcome.mapQuery, url: link, unread: false };
  return { value: null, url: link, unread: true };
}

/** The two map columns of a saved venue. */
export interface StoredMap {
  map_url: string | null;
  map_query: string | null;
}

/**
 * WHAT THE MAP BOX SHOWS (the owner, 30 Nov 2026: "I want to see what was
 * originally there, for example the Google Maps link"). The link as pasted
 * when there is one; the coordinates it resolved to are internal.
 */
export function mapFieldDisplay(venue: StoredMap): string {
  return venue.map_url ?? venue.map_query ?? "";
}

/**
 * THE BOX STILL HOLDS THE SAVED LINK, so the saved pin stands. Because the box
 * now shows the link, every save resubmits it; re-reading it each time would
 * cost a round trip to Google and could drop a good pin on a bad day. Null
 * means "read it": the link changed, or no pin was ever read from it.
 */
export function storedMapField(raw: string, stored: StoredMap): MapField | null {
  const link = raw.trim();
  if (!link || link !== stored.map_url || !stored.map_query) return null;
  return { value: stored.map_query, url: link, unread: false };
}
