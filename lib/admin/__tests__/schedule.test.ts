import { describe, expect, it } from "vitest";
import { buildSchedule, STOPPED_VISIBLE_DAYS, type ScheduleGame } from "@/lib/admin/schedule";
import { weeklyRepeatLabel } from "@/lib/admin/startsAtInput";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const NOW = new Date("2026-12-02T05:00:00.000Z");

function game(overrides: Partial<ScheduleGame> & { id: string; starts_at: string }): ScheduleGame {
  return {
    status: "published",
    repeats_weekly: false,
    repeats_from: null,
    ...overrides,
  };
}

/** A weekly chain: `count` games a week apart, each copied from the one before. */
function chain(prefix: string, firstStart: string, count: number, repeats = true): ScheduleGame[] {
  const start = new Date(firstStart).getTime();
  return Array.from({ length: count }, (_, i) =>
    game({
      id: `${prefix}-${i}`,
      starts_at: new Date(start + i * WEEK_MS).toISOString(),
      repeats_weekly: repeats,
      repeats_from: i === 0 ? null : `${prefix}-${i - 1}`,
    }),
  );
}

describe("buildSchedule", () => {
  it("turns a weekly chain into one repeating series whose tip is the newest game", () => {
    // Arrange
    const games = chain("sun", "2026-11-22T10:00:00.000Z", 3);

    // Act
    const { active, stopped } = buildSchedule(games, NOW);

    // Assert
    expect(stopped).toHaveLength(0);
    expect(active).toHaveLength(1);
    expect(active[0]?.rootId).toBe("sun-0");
    expect(active[0]?.tip.id).toBe("sun-2");
    expect(active[0]?.gameCount).toBe(3);
  });

  it("lists only the series games that have not started yet as upcoming, soonest first", () => {
    // Arrange
    const games = chain("sun", "2026-11-22T10:00:00.000Z", 3).reverse();

    // Act
    const { active } = buildSchedule(games, NOW);

    // Assert
    expect(active[0]?.upcoming.map((g) => g.id)).toEqual(["sun-2"]);
  });

  it("reads the weekday and time of the slot from the newest game, in the city", () => {
    // Arrange
    const games = chain("sun", "2026-11-22T10:00:00.000Z", 2);

    // Act
    const { active } = buildSchedule(games, NOW);

    // Assert
    const expected = weeklyRepeatLabel("2026-11-29T10:00:00.000Z");
    expect(active[0]?.weekday).toBe(expected?.weekday);
    expect(active[0]?.time).toBe(expected?.time);
  });

  it("counts a ticked game with no copies yet as a repeating series", () => {
    // Arrange
    const games = [game({ id: "new", starts_at: "2026-12-05T11:00:00.000Z", repeats_weekly: true })];

    // Act
    const { active } = buildSchedule(games, NOW);

    // Assert
    expect(active.map((s) => s.rootId)).toEqual(["new"]);
  });

  it("leaves out a one-off game that was never made recurring", () => {
    // Arrange
    const games = [game({ id: "one-off", starts_at: "2026-12-05T11:00:00.000Z" })];

    // Act
    const { active, stopped } = buildSchedule(games, NOW);

    // Assert
    expect(active).toHaveLength(0);
    expect(stopped).toHaveLength(0);
  });

  it("puts a series whose newest game is unticked under stopped", () => {
    // Arrange
    const games = chain("tue", "2026-11-17T12:00:00.000Z", 3);
    const tip = games[2];
    if (tip) tip.repeats_weekly = false;

    // Act
    const { active, stopped } = buildSchedule(games, NOW);

    // Assert
    expect(active).toHaveLength(0);
    expect(stopped.map((s) => s.rootId)).toEqual(["tue-0"]);
    expect(stopped[0]?.repeating).toBe(false);
  });

  it("hides a stopped series whose last game is older than the visible window", () => {
    // Arrange
    const longAgo = new Date(NOW.getTime() - (STOPPED_VISIBLE_DAYS + 14) * DAY_MS).toISOString();
    const games = chain("old", longAgo, 2, false);

    // Act
    const { stopped } = buildSchedule(games, NOW);

    // Assert
    expect(stopped).toHaveLength(0);
  });

  it("orders repeating series Monday first, then by time of day", () => {
    // Arrange — Sunday, Monday evening, Monday morning (UTC instants a week apart from the same base).
    const sunday = chain("sun", "2026-11-29T10:00:00.000Z", 1);
    const mondayLate = chain("mon-late", "2026-11-30T12:00:00.000Z", 1);
    const mondayEarly = chain("mon-early", "2026-11-30T02:00:00.000Z", 1);
    const games = [...sunday, ...mondayLate, ...mondayEarly];

    // Act
    const { active } = buildSchedule(games, NOW);

    // Assert
    expect(active.map((s) => s.rootId)).toEqual(["mon-early-0", "mon-late-0", "sun-0"]);
  });

  it("starts a chain at a copy whose original is not in the list", () => {
    // Arrange — the original was deleted or is a draft, so the copy points at nothing we hold.
    const games = [
      game({ id: "copy", starts_at: "2026-12-06T10:00:00.000Z", repeats_weekly: true, repeats_from: "gone" }),
    ];

    // Act
    const { active } = buildSchedule(games, NOW);

    // Assert
    expect(active.map((s) => s.rootId)).toEqual(["copy"]);
  });
});
