import { describe, expect, it } from "vitest";
import { mapFieldDisplay, mapFieldFromOutcome, storedMapField } from "@/lib/venues/mapField";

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

describe("mapFieldDisplay", () => {
  it("shows the link the admin pasted, not the coordinates it resolved to", () => {
    // Act
    const shown = mapFieldDisplay({ map_url: LINK, map_query: "13.72519,100.593563" });

    // Assert
    expect(shown).toBe(LINK);
  });

  it("shows a typed place name when no link was pasted", () => {
    // Act
    const shown = mapFieldDisplay({ map_url: null, map_query: "Cruzeiro Bangkok" });

    // Assert
    expect(shown).toBe("Cruzeiro Bangkok");
  });

  it("is empty when nothing was saved", () => {
    // Act
    const shown = mapFieldDisplay({ map_url: null, map_query: null });

    // Assert
    expect(shown).toBe("");
  });
});

describe("storedMapField", () => {
  const stored = { map_url: LINK, map_query: "13.72519,100.593563" };

  it("keeps the saved pin when the box still holds the saved link", () => {
    // Act
    const field = storedMapField(` ${LINK} `, stored);

    // Assert
    expect(field).toEqual({ value: "13.72519,100.593563", url: LINK, unread: false });
  });

  it("re-reads a link that changed", () => {
    // Act
    const field = storedMapField("https://maps.app.goo.gl/other", stored);

    // Assert
    expect(field).toBeNull();
  });

  it("re-reads the saved link when no pin was ever read from it", () => {
    // Act
    const field = storedMapField(LINK, { map_url: LINK, map_query: null });

    // Assert
    expect(field).toBeNull();
  });
});
