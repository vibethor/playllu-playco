import { hasFinished } from "@/lib/games/duration";

/**
 * WHAT COUNTS AS A GAME PLAYED — the one rule, everywhere (the owner, 29 Nov
 * 2026: "we need to accurately track this across all the platform").
 *
 * A booking counts when the spot was HELD (reserved or confirmed, not cancelled
 * or expired) and the game HAPPENED: marked played or settled, or past its final
 * whistle and not cancelled. The nightly sweep marks games played once a day;
 * nothing waits for it.
 *
 * The database states the same rule in `public.game_has_been_played()`, which
 * the lineup counts, the public profile and players met all use. If one changes,
 * change both.
 */

const HELD_BOOKING_STATUSES: ReadonlySet<string> = new Set(["reserved", "confirmed"]);

export interface PlayedGameFacts {
  status: string;
  startsAt: string | Date | number;
  durationMinutes: number | null | undefined;
}

export function hasBeenPlayed(game: PlayedGameFacts, now: number): boolean {
  if (game.status === "played" || game.status === "settled") return true;
  if (game.status !== "published" && game.status !== "full") return false;
  return hasFinished(game.startsAt, game.durationMinutes, now);
}

export function bookingHoldsSpot(status: string): boolean {
  return HELD_BOOKING_STATUSES.has(status);
}

export function countsAsPlayed(bookingStatus: string, game: PlayedGameFacts, now: number): boolean {
  return bookingHoldsSpot(bookingStatus) && hasBeenPlayed(game, now);
}
