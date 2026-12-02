import Link from "next/link";
import { TransitionButton } from "@/components/admin/TransitionButton";
import { resumeSeriesAction, stopSeriesAction } from "@/app/admin/schedule/actions";
import type { AdminGameRow } from "@/lib/admin/queries";
import type { ScheduleSeries } from "@/lib/admin/schedule";
import { formatGameDateShort, formatThb } from "@/lib/format";
import { courtFormat } from "@/lib/games/teams";
import { strings } from "@/lib/strings";

const s = strings.admin.schedule;

type ScheduledGame = AdminGameRow & { repeats_weekly?: boolean | null; repeats_from?: string | null };

/**
 * One weekly slot on the Schedule: when and where it runs, the weeks already on the list, and the switch.
 *
 * "Change" opens the NEWEST game's edit form: the next week is copied from it, so an edit there is an edit to every
 * week after. The switch posts the series' FIRST game (see `app/admin/schedule/actions.ts`).
 */
export function SeriesCard({ series }: { series: ScheduleSeries<ScheduledGame> }) {
  const { tip } = series;
  const details = s.details
    .replace("{venue}", tip.venue)
    .replace("{length}", String(tip.duration_minutes ?? "—"))
    .replace("{format}", courtFormat(tip.format) ?? "—")
    .replace("{price}", formatThb(tip.price_thb))
    .replace("{capacity}", String(tip.capacity));

  return (
    <li data-testid="schedule-series" className="lifted rounded-card p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="m-0 text-[17px] font-semibold text-bone">
            {s.slot.replace("{weekday}", series.weekday).replace("{time}", series.time)}
          </h3>
          <p className="mt-1 text-small text-muted">{details}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {series.repeating ? (
            <>
              <Link
                href={`/admin/games/${tip.id}#edit-game`}
                data-testid="schedule-edit"
                title={s.editHint}
                className="inline-flex min-h-11 items-center rounded-control border border-hairline-strong px-5 text-[14px] font-extrabold uppercase tracking-wide text-bone no-underline transition-colors hover:border-hairline-accent hover:text-accent"
              >
                {s.edit}
              </Link>
              <TransitionButton
                action={stopSeriesAction}
                gameId={series.rootId}
                label={s.stop}
                testId="schedule-stop"
                tone="secondary"
              />
            </>
          ) : (
            <TransitionButton
              action={resumeSeriesAction}
              gameId={series.rootId}
              label={s.resume}
              testId="schedule-resume"
            />
          )}
        </div>
      </div>

      {/* A stopped series still lists weeks already made, so they can be opened and cancelled. */}
      {series.repeating || series.upcoming.length > 0 ? (
        <UpcomingGames games={series.upcoming} />
      ) : (
        <p className="mt-3 text-[12px] text-faint">
          {s.lastGame.replace("{date}", formatGameDateShort(tip.starts_at))}
        </p>
      )}
    </li>
  );
}

function UpcomingGames({ games }: { games: ScheduledGame[] }) {
  if (games.length === 0) return <p className="mt-3 text-[12px] text-faint">{s.noUpcoming}</p>;

  return (
    <div className="mt-3">
      <p className="m-0 text-[10px] uppercase tracking-eyebrow text-muted">{s.upcomingLabel}</p>
      <ul className="mt-2 flex list-none flex-wrap gap-2 p-0">
        {games.map((game) => {
          const cancelled = game.status === "cancelled";
          return (
            <li key={game.id}>
              <Link
                href={`/admin/games/${game.id}`}
                data-testid="schedule-upcoming-game"
                className="inline-flex items-center gap-2 rounded-pill border border-hairline px-3 py-1 text-[12px] text-bone no-underline transition-colors hover:border-accent hover:text-accent"
              >
                <span className={cancelled ? "line-through text-muted" : undefined}>
                  {formatGameDateShort(game.starts_at)}
                </span>
                <span className="text-muted">
                  {cancelled
                    ? s.cancelled
                    : s.booked
                        .replace("{taken}", String(game.activeCount))
                        .replace("{capacity}", String(game.capacity))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
