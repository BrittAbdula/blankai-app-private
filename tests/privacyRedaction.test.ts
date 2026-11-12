import { describe, expect, it } from "vitest";
import {
  clampRegion,
  privateTextRegions,
} from "../client/src/lib/privacyRedaction";
const words = (strings: string[]) =>
  strings.map((text, i) => ({
    text,
    bbox: { x0: i * 50, y0: 20, x1: i * 50 + 45, y1: 40 },
  }));
describe("private text suggestions", () => {
  it("covers the whole email, even when OCR splits punctuation", () => {
    const result = privateTextRegions(
      [{ words: words(["alex", "@", "example", ".", "com"]) }],
      600,
      200
    );
    expect(result).toHaveLength(1);
    expect(result[0].kind).toBe("Email");
    expect(result[0].width).toBeGreaterThan(240);
    expect(JSON.stringify(result)).not.toContain("alex");
  });
  it("finds international and Chinese phone numbers", () => {
    const result = privateTextRegions(
      [
        { words: words(["+1", "(415)", "555-0123"]) },
        { words: words(["13800138000"]) },
      ],
      600,
      200
    );
    expect(result.map(r => r.kind)).toEqual(["Phone", "Phone"]);
  });
  it("ignores short numbers and ordinary text", () => {
    expect(
      privateTextRegions(
        [{ words: words(["Order", "12345", "Hello"]) }],
        600,
        200
      )
    ).toEqual([]);
  });
  it("handles full-width phone digits", () => {
    expect(
      privateTextRegions(
        [{ words: words(["１３８００１３８０００"]) }],
        600,
        200
      )[0].kind
    ).toBe("Phone");
  });
  it("clips rectangles to image bounds", () => {
    expect(
      clampRegion({ x: -4, y: 90, width: 500, height: 50 }, 100, 100)
    ).toEqual({ x: 0, y: 90, width: 100, height: 10 });
  });
});
