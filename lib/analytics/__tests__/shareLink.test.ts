import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shareLinkRedirects, shareLinkSuffixes, shareLinkUrl } from "@/lib/analytics/shareLink";

const GAME_ROUTE_DIR = path.resolve(__dirname, "../../../app/game/[id]");

/**
 * A link a player shares used to be the bare game address, so every visit it
 * brought landed in GA4 as "Direct" (tracking audit, 30 Nov 2026: 79% of
 * sessions had no source). The shared address now ends in a short suffix, and
 * a redirect turns the suffix into tags.
 */
describe("shareLinkUrl — the address a share control hands out", () => {
  it("ends a WhatsApp share in /wa, short enough to read in a message", () => {
    // Arrange
    const gameUrl = "https://example.test/game/12";

    // Act
    const shared = shareLinkUrl(gameUrl, "whatsapp");

    // Assert
    expect(shared).toBe("https://example.test/game/12/wa");
  });

  it("ends a copied link in /link, so the two controls can be told apart", () => {
    // Arrange
    const gameUrl = "https://example.test/game/12";

    // Act
    const shared = shareLinkUrl(gameUrl, "copy");

    // Assert
    expect(shared).toBe("https://example.test/game/12/link");
  });

  it("works for a game addressed by its long id, with or without a trailing slash", () => {
    // Arrange
    const gameUrl = "https://example.test/game/77002778-c021-41fd-afd2-7121d1ca9232/";

    // Act
    const shared = shareLinkUrl(gameUrl, "whatsapp");

    // Assert
    expect(shared).toBe("https://example.test/game/77002778-c021-41fd-afd2-7121d1ca9232/wa");
  });

  it("leaves an address that is not a game page as it was", () => {
    // Arrange
    const notAGame = "https://example.test/games";

    // Act
    const shared = shareLinkUrl(notAGame, "whatsapp");

    // Assert
    expect(shared).toBe(notAGame);
  });

  it("returns an address it cannot parse as it was, rather than breaking the share", () => {
    // Arrange
    const notAUrl = "not a url";

    // Act
    const shared = shareLinkUrl(notAUrl, "whatsapp");

    // Assert
    expect(shared).toBe(notAUrl);
  });
});

describe("shareLinkRedirects — the suffix becomes tags GA4 and HQ can read", () => {
  it("sends /game/:id/wa to the game tagged as a WhatsApp share", () => {
    // Arrange
    const redirects = shareLinkRedirects();

    // Act
    const whatsapp = redirects.find((r) => r.source === "/game/:id/wa");

    // Assert
    expect(whatsapp?.destination).toBe(
      "/game/:id?utm_source=whatsapp&utm_medium=share&utm_campaign=player_share",
    );
  });

  it("sends /game/:id/link to the game tagged as a copied link", () => {
    // Arrange
    const redirects = shareLinkRedirects();

    // Act
    const copied = redirects.find((r) => r.source === "/game/:id/link");

    // Assert
    expect(copied?.destination).toBe(
      "/game/:id?utm_source=copy_link&utm_medium=share&utm_campaign=player_share",
    );
  });

  it("makes every share redirect temporary, as the marketing short links are", () => {
    // Arrange
    const redirects = shareLinkRedirects();

    // Act
    const permanent = redirects.filter((r) => r.permanent !== false);

    // Assert
    expect(permanent).toEqual([]);
  });

  it("has a redirect for every suffix a share control can hand out", () => {
    // Arrange
    const sources = shareLinkRedirects().map((r) => r.source);

    // Act
    const missing = shareLinkSuffixes().filter((suffix) => !sources.includes(`/game/:id/${suffix}`));

    // Assert
    expect(missing).toEqual([]);
  });

  it("never shadows a page under the game route", () => {
    // Arrange
    const suffixes = shareLinkSuffixes();

    // Act
    const shadowed = suffixes.filter((suffix) => existsSync(path.join(GAME_ROUTE_DIR, suffix)));

    // Assert
    expect(shadowed).toEqual([]);
  });
});
