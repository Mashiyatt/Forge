import { describe, expect, it } from "vitest";
import { assembleWebPreview } from "./preview/assemble";

describe("assembleWebPreview", () => {
  it("produces html for a basic project", () => {
    const files = new Map([
      ["index.html", "<!doctype html><html><body><h1>hi</h1></body></html>"],
    ]);
    const result = assembleWebPreview({ files, entry: "index.html" });
    expect(result.ok).toBe(true);
    expect(result.html).toContain("hi");
  });
});
