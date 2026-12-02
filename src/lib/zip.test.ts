import { describe, expect, it } from "vitest";
import { crc32, createZip } from "./zip";

const encoder = new TextEncoder();

describe("crc32", () => {
  it("matches the standard CRC-32 of 'hello'", () => {
    expect(crc32(encoder.encode("hello"))).toBe(0x3610a686);
  });
});

describe("createZip", () => {
  const entries = [
    { path: "index.html", data: encoder.encode("<h1>hi</h1>") },
    { path: "assets/logo.svg", data: encoder.encode("<svg/>") },
  ];

  it("produces a valid local header and end-of-central-directory", () => {
    const zip = createZip(entries, new Date(2026, 0, 2, 3, 4, 6));
    expect(Array.from(zip.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const endOffset = zip.length - 22;
    expect(view.getUint32(endOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(endOffset + 10, true)).toBe(entries.length);
  });

  it("stores UTF-8 names and payloads", () => {
    const zip = createZip(entries);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain("index.html");
    expect(text).toContain("assets/logo.svg");
    expect(text).toContain("<h1>hi</h1>");
  });

  it("encodes moderately sized files", () => {
    const big = encoder.encode("x".repeat(200_000));
    const zip = createZip([{ path: "big.txt", data: big }]);
    expect(zip.length).toBeGreaterThan(200_000);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(14, true)).toBe(crc32(big));
  });
});
