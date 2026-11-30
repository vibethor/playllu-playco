"use client";

import { useEffect } from "react";
import { FIRST_TOUCH_STORAGE_KEY, firstTouchFrom, type FirstTouch as FirstTouchNote } from "@/lib/analytics/firstTouch";
import { CONSENT_CHANGED_EVENT, consentAllows, readConsentFrom } from "@/lib/consent";

/**
 * Keeps the note of how this visitor first arrived (see
 * `lib/analytics/firstTouch.ts`), so sign-up can write it to the player.
 *
 * READ ON ARRIVAL, STORED ONLY WITH CONSENT. The address and referrer are read
 * once, when the first page mounts: a client-side navigation would have lost
 * them. They are held in memory and written to `localStorage` only if the
 * visitor allows analytics, now or when they answer the banner on this page.
 *
 * NEVER OVERWRITTEN. A note that is already there stays: the first touch is the
 * one that counts.
 */
export function FirstTouch() {
  useEffect(() => {
    const arrival = firstTouchFrom(window.location.href, document.referrer);
    if (!arrival) return;

    const keepIfAllowed = (): void => {
      if (!consentAllows("analytics", readConsentFrom(document.cookie))) return;
      keepFirstTouch(arrival);
    };

    keepIfAllowed();
    window.addEventListener(CONSENT_CHANGED_EVENT, keepIfAllowed);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, keepIfAllowed);
  }, []);

  return null;
}

/**
 * Writes the note unless one is already stored. Returns whether a note is now
 * in storage. Storage can be unavailable (private mode, a full quota, a
 * blocked origin); then there is simply no note, and sign-up records nothing.
 */
function keepFirstTouch(note: FirstTouchNote): boolean {
  try {
    if (window.localStorage.getItem(FIRST_TOUCH_STORAGE_KEY) === null) {
      window.localStorage.setItem(FIRST_TOUCH_STORAGE_KEY, JSON.stringify(note));
    }
    return true;
  } catch {
    return false;
  }
}

/** The raw stored note, or null when there is none or storage cannot be read. */
export function readStoredFirstTouch(): string | null {
  try {
    return window.localStorage.getItem(FIRST_TOUCH_STORAGE_KEY);
  } catch {
    return null;
  }
}
