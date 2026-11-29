import { describe, expect, it } from "vitest";
import { lineupSeats, type LineupRow } from "@/lib/games/lineup";

/**
 * The lineup on a game page (the owner, 29 Nov 2026: the count beside a name
 * must be that player's own). The view returns rows in no particular order and
 * the page sorts them; the count has to travel WITH its player through the sort.
 */

function player(nickname: string, gamesPlayed: number): LineupRow {
  return { nickname, photo_path: null, is_guest: false, guest_of: null, guest_index: null, games_played: gamesPlayed };
}

function guestOf(owner: string): LineupRow {
  return { nickname: null, photo_path: null, is_guest: true, guest_of: owner, guest_index: 1, games_played: 0 };
}

describe("lineupSeats", () => {
  it("keeps each player's games count beside that player after sorting", () => {
    // Arrange: the order the view returned on 29 Nov, which is not alphabetical.
    const rows = [player("Steve", 3), player("Aleq", 1), guestOf("Jay"), player("Jay", 2)];

    // Act
    const seats = lineupSeats(rows);

    // Assert
    expect(seats.map((seat) => [seat.nickname, seat.gamesPlayed])).toEqual([
      ["Aleq", 1],
      ["Jay", 2],
      ["Steve", 3],
      [null, 0],
    ]);
  });

  it("puts guests after every named player", () => {
    // Arrange
    const rows = [guestOf("Aleq"), player("Zed", 0)];

    // Act
    const seats = lineupSeats(rows);

    // Assert
    expect(seats.map((seat) => seat.isGuest)).toEqual([false, true]);
  });
});
