import { describe, expect, it } from "vitest";
import { firstTouchFrom, parseFirstTouch } from "@/lib/analytics/firstTouch";

/**
 * How a player first found us (tracking audit, 30 Nov 2026). Read from the
 * first page of a visit, kept in the browser only with analytics consent, and
 * written to the player once at sign-up.
 */
describe("firstTouchFrom — what the first page of a visit says about its source", () => {
  it("reads the utm tags and the landing path of a tagged visit", () => {
    // Arrange
    const page = "https://example.test/games?utm_source=reclub&utm_medium=referral&utm_campaign=launch&utm_content=listing";

    // Act
    const touch = firstTouchFrom(page, "");

    // Assert
    expect(touch).toEqual({
      source: "reclub",
      medium: "referral",
      campaign: "launch",
      content: "listing",
      landingPath: "/games",
      referrerHost: null,
    });
  });

  it("keeps the site that linked to us when the browser names it", () => {
    // Arrange
    const page = "https://example.test/game/12";
    const referrer = "https://l.instagram.com/?u=whatever";

    // Act
    const touch = firstTouchFrom(page, referrer);

    // Assert
    expect(touch?.referrerHost).toBe("l.instagram.com");
    expect(touch?.source).toBeNull();
  });

  it("does not call our own pages a referrer", () => {
    // Arrange
    const page = "https://example.test/game/12";
    const referrer = "https://example.test/games";

    // Act
    const touch = firstTouchFrom(page, referrer);

    // Assert
    expect(touch?.referrerHost).toBeNull();
  });

  it("drops the query from the landing path, so no tag or token is kept in it", () => {
    // Arrange
    const page = "https://example.test/game/12?signed_up=1&token=secret#lineup";

    // Act
    const touch = firstTouchFrom(page, "");

    // Assert
    expect(touch?.landingPath).toBe("/game/12");
  });

  it("is nothing for an address that does not parse", () => {
    // Arrange
    const page = "not a url";

    // Act
    const touch = firstTouchFrom(page, "");

    // Assert
    expect(touch).toBeNull();
  });
});

describe("parseFirstTouch — only a value this app wrote is read back", () => {
  it("reads back what firstTouchFrom produced", () => {
    // Arrange
    const stored = JSON.stringify(firstTouchFrom("https://example.test/games?utm_source=whatsapp&utm_medium=share", ""));

    // Act
    const touch = parseFirstTouch(stored);

    // Assert
    expect(touch).toEqual({
      source: "whatsapp",
      medium: "share",
      campaign: null,
      content: null,
      landingPath: "/games",
      referrerHost: null,
    });
  });

  it("is nothing when storage holds nothing", () => {
    // Arrange
    const stored = null;

    // Act
    const touch = parseFirstTouch(stored);

    // Assert
    expect(touch).toBeNull();
  });

  it("is nothing for a value of the wrong shape", () => {
    // Arrange
    const stored = JSON.stringify({ source: 42, landingPath: ["/games"] });

    // Act
    const touch = parseFirstTouch(stored);

    // Assert
    expect(touch).toBeNull();
  });

  it("is nothing for text that is not JSON", () => {
    // Arrange
    const stored = "{not json";

    // Act
    const touch = parseFirstTouch(stored);

    // Assert
    expect(touch).toBeNull();
  });
});
