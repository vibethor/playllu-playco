import { weeklyRepeatLabel } from "@/lib/admin/startsAtInput";

/**
 * The admin Schedule (owner, 2 Dec 2026): every weekly slot in one place, with a switch to stop it.
 *
 * A SERIES IS A CHAIN OF GAMES, NOT A ROW OF ITS OWN. `extend_weekly_games` copies a game a week later and points the
 * copy at it (`repeats_from`), so a series is the walk from the first game to the TIP — the newest game, which is the
 * one the sweep copies next and whose `repeats_weekly` decides whether it will. This module rebuilds those chains from
 * the admin games list; it reads nothing and writes nothing.
 *
 * WHAT COUNTS. A chain of two or more games, or one game ticked "Make this game recurring?" that has not been copied
 * yet. A one-off game is not a series. A STOPPED series stays on the page for `STOPPED_VISIBLE_DAYS` after its last
 * game, so it can be switched back on; after that it is history and only the games list shows it.
 */
export const STOPPED_VISIBLE_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

const WEEKDAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The columns the schedule needs; the admin games list carries them all (`select("*")`). */
export interface ScheduleGame {
  id: string;
  starts_at: string;
  status: string;
  /** Absent on a database without the weekly-games migration. */
  repeats_weekly?: boolean | null;
  repeats_from?: string | null;
}

export interface ScheduleSeries<G extends ScheduleGame> {
  /** The first game of the chain. Switching the series on or off is applied from here, so every game agrees. */
  rootId: string;
  /** The newest game: the one the next week is copied from, and the one to edit to change later weeks. */
  tip: G;
  /** Whether the next week will be created. */
  repeating: boolean;
  /** Games of the series that have not started yet, soonest first (cancelled ones included, marked by status). */
  upcoming: G[];
  gameCount: number;
  /** "Sunday", "17:00" — the slot, in the city. */
  weekday: string;
  time: string;
}

export interface Schedule<G extends ScheduleGame> {
  active: ScheduleSeries<G>[];
  stopped: ScheduleSeries<G>[];
}

function walkChain<G extends ScheduleGame>(root: G, copyOf: Map<string, G>): G[] {
  const games = [root];
  const seen = new Set([root.id]);
  let next = copyOf.get(root.id);
  // `seen` guards against a cycle the database cannot produce today; a loop here would hang the page.
  while (next && !seen.has(next.id)) {
    games.push(next);
    seen.add(next.id);
    next = copyOf.get(next.id);
  }
  return games;
}

function toSeries<G extends ScheduleGame>(games: G[], now: Date): ScheduleSeries<G> | null {
  const root = games[0];
  const tip = games[games.length - 1];
  if (!root || !tip) return null;

  const isSeries = games.length > 1 || tip.repeats_weekly === true;
  if (!isSeries) return null;

  const slot = weeklyRepeatLabel(tip.starts_at);
  const upcoming = games
    .filter((g) => new Date(g.starts_at).getTime() >= now.getTime())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  return {
    rootId: root.id,
    tip,
    repeating: tip.repeats_weekly === true,
    upcoming,
    gameCount: games.length,
    weekday: slot?.weekday ?? "",
    time: slot?.time ?? "",
  };
}

function bySlot<G extends ScheduleGame>(a: ScheduleSeries<G>, b: ScheduleSeries<G>): number {
  const day = WEEKDAY_ORDER.indexOf(a.weekday) - WEEKDAY_ORDER.indexOf(b.weekday);
  return day !== 0 ? day : a.time.localeCompare(b.time);
}

export function buildSchedule<G extends ScheduleGame>(games: G[], now: Date): Schedule<G> {
  const byId = new Map(games.map((g) => [g.id, g]));
  const copyOf = new Map<string, G>();
  for (const g of games) {
    if (g.repeats_from && byId.has(g.repeats_from)) copyOf.set(g.repeats_from, g);
  }

  // A root is a game that is nobody's copy — or whose original is not in the list (deleted, or a draft).
  const roots = games.filter((g) => !g.repeats_from || !byId.has(g.repeats_from));
  const series = roots
    .map((root) => toSeries(walkChain(root, copyOf), now))
    .filter((s): s is ScheduleSeries<G> => s !== null);

  const stoppedSince = now.getTime() - STOPPED_VISIBLE_DAYS * DAY_MS;
  return {
    active: series.filter((s) => s.repeating).sort(bySlot),
    stopped: series
      .filter((s) => !s.repeating && new Date(s.tip.starts_at).getTime() >= stoppedSince)
      .sort(bySlot),
  };
}
