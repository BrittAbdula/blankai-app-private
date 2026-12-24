import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { stripMediapipeLogger } from "../scripts/vite-strip-mediapipe-logging";

const bundle = readFileSync(
  createRequire(import.meta.url)
    .resolve("@mediapipe/tasks-vision")
    .replace(/\.\w+$/, ".mjs"),
  "utf8"
);

describe("MediaPipe usage logging", () => {
  it("removes only the logger from the installed library", () => {
    const stripped = stripMediapipeLogger(bundle);
    expect(bundle.length - stripped.length).toBeLessThan(120);
    expect(stripped).not.toContain('runningMode??""');
  });
  it("refuses a library version it does not recognise", () => {
    expect(() => stripMediapipeLogger("export {}")).toThrow(/found 0/);
  });
});
