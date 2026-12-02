"use server";

import { revalidatePath } from "next/cache";
import type { TransitionState } from "@/lib/admin/actionState";
import { toAdminErrorMessage } from "@/lib/admin/errors";
import { extendWeeklyGames, setRepeatsWeekly } from "@/lib/admin/weeklyGames";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createServerSupabaseClient } from "@/lib/supabase/clients";

/**
 * The Schedule's switch: stop a weekly series, or turn it back on.
 *
 * THE GAME ID POSTED IS THE SERIES' FIRST GAME. `set_game_repeats_weekly` applies to that game and every later copy,
 * so posting the first one makes the whole chain agree — no older game is left ticked to re-arm the series when
 * somebody re-saves it in the game form. Stopping only ends the copying: games already created stay on the list and
 * are cancelled one by one from their own page.
 *
 * On the admin's own session client, like every admin write (`app/admin/games/actions.ts`): the RPC re-checks.
 */
async function setSeries(formData: FormData, repeats: boolean): Promise<TransitionState> {
  await requireAdmin();

  const gameId = String(formData.get("gameId") ?? "");
  if (!gameId) return { status: "error", message: toAdminErrorMessage("GAME_NOT_FOUND") };

  const supabase = await createServerSupabaseClient();
  const error = await setRepeatsWeekly(supabase, gameId, repeats);
  if (error) return { status: "error", message: toAdminErrorMessage(error) };

  // Switched back on: make next week straight away rather than at the morning sweep.
  if (repeats) await extendWeeklyGames(supabase);

  revalidatePath("/admin/schedule");
  revalidatePath("/admin/games");
  revalidatePath("/games");
  return { status: "saved" };
}

export async function stopSeriesAction(_prev: TransitionState, formData: FormData): Promise<TransitionState> {
  return setSeries(formData, false);
}

export async function resumeSeriesAction(_prev: TransitionState, formData: FormData): Promise<TransitionState> {
  return setSeries(formData, true);
}
