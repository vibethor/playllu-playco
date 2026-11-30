import { describe, expect, it } from "vitest";
import { firstSourceLabel } from "@/lib/admin/players/firstSource";

const NOTHING_RECORDED = {
  first_source: null,
  first_medium: null,
  first_referrer_host: null,
  first_landing_path: null,
};

describe("firstSourceLabel — one short phrase for how a player found us", () => {
  it("shows source and medium for a tagged first visit", () => {
    // Arrange
    const player = { ...NOTHING_RECORDED, first_source: "reclub", first_medium: "referral" };

    // Act
    const label = firstSourceLabel(player);

    // Assert
    expect(label).toBe("reclub / referral");
  });

  it("shows the source alone when no medium was recorded", () => {
    // Arrange
    const player = { ...NOTHING_RECORDED, first_source: "whatsapp" };

    // Act
    const label = firstSourceLabel(player);

    // Assert
    expect(label).toBe("whatsapp");
  });

  it("falls back to the site that linked to us when the visit had no tags", () => {
    // Arrange
    const player = { ...NOTHING_RECORDED, first_referrer_host: "l.instagram.com", first_landing_path: "/games" };

    // Act
    const label = firstSourceLabel(player);

    // Assert
    expect(label).toBe("l.instagram.com");
  });

  it("names the landing page for a direct visit, the only thing known about it", () => {
    // Arrange
    const player = { ...NOTHING_RECORDED, first_landing_path: "/game/12" };

    // Act
    const label = firstSourceLabel(player);

    // Assert
    expect(label).toBe("direct, landed on /game/12");
  });

  it("is nothing when no first source was ever recorded", () => {
    // Arrange
    const player = NOTHING_RECORDED;

    // Act
    const label = firstSourceLabel(player);

    // Assert
    expect(label).toBeNull();
  });
});
