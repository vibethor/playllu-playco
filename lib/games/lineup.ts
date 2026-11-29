import type { RosterAvatar } from "@/lib/games/queries";

/**
 * The lineup on a game page: each seat WITH its own games count.
 *
 * The count used to be read from the unsorted rows by the sorted seat's index,
 * so after sorting a name could show somebody else's number (the owner, 29 Nov
 * 2026: Jay read "First game" while Steve's 3 sat beside Hamza). Pairing before
 * sorting makes that impossible.
 */

export interface LineupRow {
  nickname: string | null;
  photo_path: string | null;
  is_guest: boolean;
  guest_of: string | null;
  guest_index: number | null;
  games_played: number | null;
}

export interface LineupSeat extends RosterAvatar {
  /** Null when the view could not count, which is not the same as zero. */
  gamesPlayed: number | null;
}

/**
 * SEATS IN RENDER ORDER: everybody with a name first, guests after them, then
 * by name, owner and index, so the order is the same on every request.
 */
export function sortRoster<T extends RosterAvatar>(seats: readonly T[]): T[] {
  return [...seats].sort((a, b) => {
    if (a.isGuest !== b.isGuest) return a.isGuest ? 1 : -1;
    const byName = (a.nickname ?? "").localeCompare(b.nickname ?? "");
    if (byName !== 0) return byName;
    const byOwner = (a.guestOf ?? "").localeCompare(b.guestOf ?? "");
    if (byOwner !== 0) return byOwner;
    return (a.guestIndex ?? 0) - (b.guestIndex ?? 0);
  });
}

export function lineupSeats(rows: readonly LineupRow[]): LineupSeat[] {
  return sortRoster(
    rows.map((row) => ({
      nickname: row.nickname,
      photoPath: row.photo_path,
      isGuest: row.is_guest,
      guestOf: row.guest_of,
      guestIndex: row.guest_index,
      gamesPlayed: typeof row.games_played === "number" ? row.games_played : null,
    })),
  );
}
