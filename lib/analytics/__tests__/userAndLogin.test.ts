import { describe, expect, it } from "vitest";
import { isLoginMethod, userIdBootstrapScript } from "@/lib/analytics/gtm";
import { consentCookieValue, makeConsent } from "@/lib/consent";

/**
 * Two corrections to the GTM v4 patch (2026-11-12).
 */
/** The consent cookie as the browser holds it, without its attributes. */
function consentCookie(categories: { analytics: boolean; marketing: boolean }): string {
  return consentCookieValue(makeConsent(categories)).split(";")[0]!;
}

/**
 * Runs the inline script against a stand-in window and document, and returns
 * what reached the dataLayer. A `gtag(...)` command is an `arguments` object
 * there; it comes back as a plain array so it can be compared.
 */
function runIdentityScript(script: string, cookie: string): unknown[] {
  const dataLayer: unknown[] = [];
  new Function("window", "document", script)({ dataLayer }, { cookie });
  return dataLayer.map((entry) =>
    Object.prototype.toString.call(entry) === "[object Arguments]" ? Array.from(entry as ArrayLike<unknown>) : entry,
  );
}

const PLAYER_ID = "4e450000-0000-0000-0000-000000000013";

describe("userIdBootstrapScript — the player id reaches the dataLayer BEFORE the container", () => {
  it("is nothing for a signed-out visitor", () => {
    expect(userIdBootstrapScript(null)).toBeNull();
  });

  it("pushes user_id and player_id as the internal id, for GTM to read", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID)!;

    // Act
    const pushed = runIdentityScript(script, "");

    // Assert
    expect(pushed[0]).toEqual({ user_id: PLAYER_ID, player_id: PLAYER_ID });
  });

  /*
   * 30 Nov 2026. GTM's Google tag received `user_id` in its settings and GA4's
   * requests still carried none; a tag that sets it from inside GTM runs after
   * the first page view has gone. A `gtag('set')` queued here, before the
   * container, is in place when that first request is built.
   */
  it("sets the id on the Google tag itself when analytics is allowed, so the first page view carries it", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID)!;
    const cookie = consentCookie({ analytics: true, marketing: false });

    // Act
    const pushed = runIdentityScript(script, cookie);

    // Assert
    expect(pushed).toEqual([
      { user_id: PLAYER_ID, player_id: PLAYER_ID },
      ["set", { user_id: PLAYER_ID }],
      ["set", "user_properties", { player_id: PLAYER_ID }],
    ]);
  });

  it("does not set the id on the Google tag when analytics was declined", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID)!;
    const cookie = consentCookie({ analytics: false, marketing: false });

    // Act
    const pushed = runIdentityScript(script, cookie);

    // Assert
    expect(pushed).toEqual([{ user_id: PLAYER_ID, player_id: PLAYER_ID }]);
  });

  it("does not set the id on the Google tag before the banner was answered", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID)!;

    // Act
    const pushed = runIdentityScript(script, "some-other-cookie=1");

    // Assert
    expect(pushed).toEqual([{ user_id: PLAYER_ID, player_id: PLAYER_ID }]);
  });

  it("marks a staff session as internal traffic from the first request, whatever the consent", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID, { internal: true })!;

    // Act
    const pushed = runIdentityScript(script, "");

    // Assert
    expect(pushed).toEqual([
      { user_id: PLAYER_ID, player_id: PLAYER_ID, traffic_type: "internal" },
      ["set", { traffic_type: "internal" }],
    ]);
  });

  it("says nothing about traffic type for an ordinary player", () => {
    // Arrange
    const script = userIdBootstrapScript(PLAYER_ID, { internal: false })!;

    // Act
    const pushed = runIdentityScript(script, consentCookie({ analytics: true, marketing: true }));

    // Assert
    expect(JSON.stringify(pushed)).not.toContain("traffic_type");
  });

  it("cannot be turned into markup by a hostile value", () => {
    expect(userIdBootstrapScript("</script><script>alert(1)</script>")).not.toContain("</script>");
  });
});

describe("isLoginMethod — every way a player signs in is counted", () => {
  it("counts the magic link as well as the password and the code", () => {
    expect(["password", "email", "magic_link"].every(isLoginMethod)).toBe(true);
  });

  it("ignores anything else in the address bar", () => {
    expect(isLoginMethod("admin")).toBe(false);
    expect(isLoginMethod(null)).toBe(false);
  });
});
