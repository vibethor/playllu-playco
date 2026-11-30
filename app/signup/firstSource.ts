"use server";

import type { FirstTouch } from "@/lib/analytics/firstTouch";
import { createServerSupabaseClient } from "@/lib/supabase/clients";

/**
 * Writes how the signed-in player first found us (tracking audit, 30 Nov 2026).
 *
 * Called once by `SignUpEvent`, on the first page after an account is created,
 * with the note the browser kept (`lib/analytics/firstTouch.ts`). The database
 * function does the rest: it finds the caller's own row through their session,
 * writes only if nothing is recorded yet, and tidies and limits every value, so
 * nothing here trusts what the browser sent.
 *
 * BEST EFFORT, like `record_my_referrer`: a failure is logged and never reaches
 * the new player. Their account exists either way.
 */
export async function recordFirstSource(touch: FirstTouch): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc("record_my_first_source", {
    p_source: touch.source,
    p_medium: touch.medium,
    p_campaign: touch.campaign,
    p_content: touch.content,
    p_landing_path: touch.landingPath,
    p_referrer_host: touch.referrerHost,
  });
  if (error) console.error("record_my_first_source failed", error.message);
}
