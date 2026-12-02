import { describe, expect, it } from "vitest";
import { sanitizeSettings } from "./settings";
import { DEFAULT_SETTINGS } from "./types";

describe("sanitizeSettings", () => {
  it("returns defaults for garbage input", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings("nope")).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(42)).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps numeric ranges", () => {
    const settings = sanitizeSettings({ fontSize: 900, tabSize: 0, theme: "light" });
    expect(settings.fontSize).toBe(26);
    expect(settings.tabSize).toBe(1);
    expect(settings.theme).toBe("light");
  });

  it("ignores unknown theme values", () => {
    expect(sanitizeSettings({ theme: "neon" }).theme).toBe("dark");
  });

  it("keeps booleans and rejects non-booleans", () => {
    const settings = sanitizeSettings({ autoRefresh: false, confirmDelete: "yes" });
    expect(settings.autoRefresh).toBe(false);
    expect(settings.confirmDelete).toBe(true);
  });
});
