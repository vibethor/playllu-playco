import Link from "next/link";
import { SeriesCard } from "@/components/admin/schedule/SeriesCard";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { listAllGames } from "@/lib/admin/queries";
import { buildSchedule } from "@/lib/admin/schedule";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { strings } from "@/lib/strings";

export const metadata = { title: strings.admin.schedule.title };

export const dynamic = "force-dynamic";

const s = strings.admin.schedule;

/**
 * Every weekly game in one place (owner, 2 Dec 2026): the slots that repeat, the weeks already made, and a switch to
 * stop a slot or start it again. The series are rebuilt from the games list by `lib/admin/schedule.ts`; nothing new is
 * stored. A database without the weekly-games migration has no `repeats_*` columns, so the page simply lists nothing.
 */
export default async function AdminSchedulePage() {
  // Before any read — the layout renders in parallel (`lib/auth/__tests__/adminPagesGuarded.test.ts`).
  await requireAdmin();

  const games = await listAllGames();
  const { active, stopped } = buildSchedule(games, new Date());

  return (
    <>
      <PageHeader
        title={s.title}
        lede={active.length > 0 ? s.lede : s.ledeEmpty}
        actions={
          <Link
            href="/admin/games/new"
            data-testid="schedule-add"
            className="inline-flex min-h-11 items-center rounded-control bg-volt px-5 text-[15px] font-extrabold uppercase tracking-wide text-ink no-underline"
          >
            {s.addWeekly}
          </Link>
        }
      />

      {active.length > 0 && (
        <section className="mt-6" aria-labelledby="schedule-repeating">
          <h3 id="schedule-repeating" className="m-0 text-[10px] font-normal uppercase tracking-eyebrow text-accent-dim">
            {s.repeatingTitle}
          </h3>
          <ul data-testid="schedule-active" className="mt-3 list-none space-y-2 p-0">
            {active.map((series) => (
              <SeriesCard key={series.rootId} series={series} />
            ))}
          </ul>
        </section>
      )}

      {stopped.length > 0 && (
        <section className="mt-8" aria-labelledby="schedule-stopped">
          <h3 id="schedule-stopped" className="m-0 text-[10px] font-normal uppercase tracking-eyebrow text-accent-dim">
            {s.stoppedTitle}
          </h3>
          <p className="mt-1 text-[12px] text-faint">{s.stoppedHint}</p>
          <ul data-testid="schedule-stopped" className="mt-3 list-none space-y-2 p-0">
            {stopped.map((series) => (
              <SeriesCard key={series.rootId} series={series} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
