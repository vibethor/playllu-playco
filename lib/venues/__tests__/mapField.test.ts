import { describe, expect, it } from "vitest";
import { mapFieldFromOutcome } from "@/lib/venues/mapField";

/**
 * A venue always saves (the owner, 30 Nov 2026: "I just added a Cruzeiro venue
 * and it doesn't save it"). The Maps link is a convenience; one Google would not
 * let the server read must never cost the admin the venue itself.
 */

const LINK = "https://maps.app.goo.gl/pyHngKTTc9CUDNCG6";

describe("mapFieldFromOutcome", () => {
  it("keeps the pin and the link when the link was read", () => {
    // Act
    const field = mapFieldFromOutcome(LINK, { ok: true, mapQuery: "13.72519,100.593563", from: "coordinates" });

    // Assert
    expect(field).toEqual({ value: "13.72519,100.593563", url: LINK, unread: false });
  });

  it("still saves a link it could not read, so players' Open map button opens it", () => {
    // Act
    const field = mapFieldFromOutcome(LINK, { ok: false, reason: "unparseable" });

    // Assert
    expect(field).toEqual({ value: null, url: LINK, unread: true });
  });

  it("still saves a link Google did not answer for", () => {
    // Act
    const field = mapFieldFromOutcome(LINK, { ok: false, reason: "unreachable" });

    // Assert
    expect(field).toEqual({ value: null, url: LINK, unread: true });
  });
});
