import { describe, expect, it } from "vitest";
import { buildFileTree, InvalidPathError, languageForPath, normalizeRelPath, parentPath, resolveProjectRef, slugifyProjectId } from "./paths";

describe("normalizeRelPath", () => {
  it("normalises separators and redundant segments", () => {
    expect(normalizeRelPath("./index.html")).toBe("index.html");
    expect(normalizeRelPath("a//b/./c.js")).toBe("a/b/c.js");
  });
});
