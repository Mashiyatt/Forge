import { describe, expect, it } from "vitest";
import { parseForgeUI } from "./schema";

describe("parseForgeUI", () => {
  it("parses a minimal valid document", () => {
    const result = parseForgeUI(JSON.stringify({ type: "Text", text: "hi" }));
    expect(result.ok).toBe(true);
  });

  it("rejects empty input", () => {
    const result = parseForgeUI("");
    expect(result.ok).toBe(false);
  });

  it("rejects unknown component types", () => {
    const result = parseForgeUI(JSON.stringify({ type: "Foo" }));
    expect(result.ok).toBe(false);
  });
});
