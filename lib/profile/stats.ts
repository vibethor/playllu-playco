import { pitchHours } from "@/lib/home/pitchHours";
import type { BookingWithGame } from "@/lib/booking/queries";
import { countsAsPlayed } from "@/lib/games/played";

/**
 * The three numbers at the top of a profile.
 *
 * DERIVED, NEVER STORED. There is no `players.games_played` column and this
 * round does not add one: SCOPE.md's front-end rule forbids a new column, and
 * a counter maintained by triggers is a second source of truth that can
 * disagree with the bookings it counts. Every figure here is a fold over rows
 * the page has already loaded.
 *
 * NO NEW QUERY EITHER. `listOwnBookings()` already returns each booking beside
 * its game, own-row by RLS, and it already carries `venue_id` and
 * `duration_minutes` because it selects the whole row. So this is a pure
 * function over data the account page was fetching anyway — which is also what
 * makes all three testable without a database.
 */

export interface ProfileStats {
  /** Games actually played. See `PLAYED_BOOKING_STATUSES` for what counts. */
  gamesPlayed: number;
  /** Hours on the pitch, one decimal, nulls resolved through policy. */
  hours: number;
  /** Distinct pitches. */
  venues: number;
}

/**
 * WHAT COUNTS AS A GAME PLAYED: `lib/games/played.ts`, the one rule the lineup,
 * the public profile, players met and this page all share (29 Nov 2026). It
 * was `played`/`settled` only here, so a game finished last night counted on
 * one screen and not on another until the nightly sweep ran.
 */
export function profileStats(rows: BookingWithGame[], now = Date.now()): ProfileStats {
  const played = rows.filter(({ booking, game }) =>
    countsAsPlayed(
      booking.status,
      { status: game.status, startsAt: game.starts_at, durationMinutes: game.duration_minutes },
      now,
    ),
  );

  /*
   * DISTINCT BY `venue_id`, NOT BY THE VENUE STRING.
   *
   * `games.venue` is denormalised free text captured at creation time, so the
   * same pitch appears under whatever it was called that week — and the em-dash
   * to bullet change in the fixtures means one pitch currently reads two ways
   * in production until the owner's UPDATE runs. Counting strings would report
   * that as two venues.
   *
   * Nulls are dropped rather than counted as one anonymous pitch: migration 19
   * backfilled every historic game, so a null here is a game with no venue at
   * all, which is not a pitch anybody has played on.
   */
  const venueIds = new Set(
    played
      .map(({ game }) => game.venue_id)
      .filter((id): id is string => id !== null),
  );

  return {
    gamesPlayed: played.length,
    hours: pitchHours(played.map(({ game }) => game.duration_minutes)),
    venues: venueIds.size,
  };
}

/**
 * Which stat the THIRD tile shows (round 23, item 1).
 *
 * A PURE FUNCTION BECAUSE IT IS THE CAPABILITY GATE'S VISIBLE BEHAVIOUR, and
 * the gate is the half that ships to production BEFORE the migration lands.
 * The e2e suite can only exercise one side of it — the local database has
 * `players_met`, production does not yet — so the side that will be live on
 * deploy day gets tested here instead of being reasoned about.
 *
 * NULL IS "THIS DATABASE CANNOT COUNT IT", NEVER ZERO. See
 * `lib/profile/playersMet.ts`: a zero would render `0 players met` under the
 * face of someone with a hundred games, confidently, on every request.
 */
export function thirdStat(
  stats: ProfileStats,
  playersMet: number | null,
): { key: "venues" | "met"; value: number } {
  return playersMet === null
    ? { key: "venues", value: stats.venues }
    : { key: "met", value: playersMet };
}
