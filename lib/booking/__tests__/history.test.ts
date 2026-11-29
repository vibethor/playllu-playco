import { describe, expect, it } from "vitest";
import { splitHistory } from "@/lib/booking/history";
import type { BookingWithGame } from "@/lib/booking/queries";

const NOW = new Date("2026-08-01T12:00:00Z").getTime();

function row(
  hoursFromNow: number,
  status: string,
  attendance: string | null = null,
  gameStatus = "published",
): BookingWithGame {
  const startsAt = new Date(NOW + hoursFromNow * 3_600_000).toISOString();
  return {
    booking: { id: `b${hoursFromNow}`, status, attendance } as never,
    game: { id: `g${hoursFromNow}`, starts_at: startsAt, duration_minutes: 90, status: gameStatus } as never,
    canCancel: false,
    refundable: true,
  };
}

describe("splitHistory", () => {
  it("puts active future bookings in upcoming, soonest first", () => {
    const { upcoming } = splitHistory(
      [row(72, "confirmed"), row(24, "reserved"), row(48, "confirmed")],
      NOW,
    );
    expect(upcoming.map((r) => r.game.starts_at)).toEqual([
      new Date(NOW + 24 * 3_600_000).toISOString(),
      new Date(NOW + 48 * 3_600_000).toISOString(),
      new Date(NOW + 72 * 3_600_000).toISOString(),
    ]);
  });

  it("puts everything already finished in past, most recent first", () => {
    const { past } = splitHistory([row(-72, "confirmed"), row(-24, "confirmed")], NOW);
    expect(past[0].game.starts_at).toBe(new Date(NOW - 24 * 3_600_000).toISOString());
  });

  it("drops a cancelled booking on a future game from both lists", () => {
    // Nothing to attend, and nothing to look back on.
    const { upcoming, past } = splitHistory([row(24, "cancelled")], NOW);
    expect(upcoming).toHaveLength(0);
    expect(past).toHaveLength(0);
  });

  it("keeps a cancelled booking on a past game out of Already played and the count", () => {
    // The owner, 29 Nov 2026: Already played listed games Jay had cancelled out
    // of, so the list said four while the count said two.
    const { past, gamesPlayed } = splitHistory([row(-24, "cancelled")], NOW);
    expect(past).toHaveLength(0);
    expect(gamesPlayed).toBe(0);
  });

  it("keeps a game we cancelled out of Already played", () => {
    const { past } = splitHistory([row(-24, "confirmed", null, "cancelled")], NOW);
    expect(past).toHaveLength(0);
  });

  it("lists exactly the games it counts", () => {
    const rows = [
      row(-72, "confirmed", null, "settled"),
      row(-48, "cancelled", null, "settled"),
      row(-24, "confirmed", null, "full"),
      row(-12, "cancelled", null, "cancelled"),
    ];
    const { past, gamesPlayed } = splitHistory(rows, NOW);
    expect(past).toHaveLength(2);
    expect(gamesPlayed).toBe(past.length);
  });

  it("counts every booking on a finished game as played, whatever attendance was once marked", () => {
    // ~~Excludes a marked no-show~~ — attendance is gone (the owner,
    // 2026-11-09: "remove the 'present' and 'no-show' function from the web
    // completely"), and marks recorded before that no longer count.
    expect(splitHistory([row(-24, "confirmed", null)], NOW).gamesPlayed).toBe(1);
    expect(splitHistory([row(-24, "confirmed", "present")], NOW).gamesPlayed).toBe(1);
    expect(splitHistory([row(-24, "confirmed", "no_show")], NOW).gamesPlayed).toBe(1);
  });

  it("keeps a game that has kicked off in upcoming until its final whistle", () => {
    // The owner, 2026-11-09: "the game should dissapear for the user only
    // after it has finished". An hour into a ninety-minute game.
    const { upcoming, past } = splitHistory([row(-1, "confirmed")], NOW);
    expect(upcoming).toHaveLength(1);
    expect(past).toHaveLength(0);
  });

  it("moves it to past at the final whistle", () => {
    const { upcoming, past } = splitHistory([row(-1.5, "confirmed")], NOW);
    expect(upcoming).toHaveLength(0);
    expect(past).toHaveLength(1);
  });

  it("returns empty structures for a player with no bookings", () => {
    expect(splitHistory([], NOW)).toEqual({
      upcoming: [],
      past: [],
      gamesPlayed: 0,
    });
  });
});
