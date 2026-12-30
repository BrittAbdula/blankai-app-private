import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { checkCsv, readSelection, type CheckItem } from "../client/src/lib/imageCheckBatch";
import { checksPerMinute, retrySeconds } from "../shared/openaiImage";

const png = readFileSync("client/public/examples/png-metadata-demo.png");
const image = (name = "pic.png") => new File([png], name);
async function archive(zip: JSZip) {
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return new File([bytes], "pics.zip");
}

describe("local batch preflight", () => {
  it("reads original bytes, checks magic and finds duplicate content across imports", async () => {
    const { added } = await readSelection([image()], []);
    const zip = new JSZip();
    zip.file("folder/duplicate.png", png);
    zip.file("a.jpg", readFileSync("client/public/sample.jpg"));
    zip.file("__MACOSX/._a.jpg", png);
    zip.file("nested.zip", new Uint8Array(12));
    zip.file("fake.png", "invalid");
    const result = await readSelection([await archive(zip)], added);
    expect(result.added).toHaveLength(1);
    expect(result.added[0].file.type).toBe("image/jpeg");
    expect(result.added[0].status).toBe("ready");
    expect(Buffer.from(await result.added[0].file.arrayBuffer())).toEqual(readFileSync("client/public/sample.jpg"));
    expect(result.skipped.get("Duplicate image.")).toBe(1);
    expect([...result.skipped.values()]).toEqual([1, 2]);
  });

  it("caps the queue even when appending to a batch", async () => {
    const files = Array.from({ length: 21 }, (_, i) => new File([png, String(i)], "shared.png"));
    const first = await readSelection(files.slice(0, 19), []);
    const rest = await readSelection(files.slice(19), first.added);
    expect(first.added.length).toBe(19);
    expect(rest.added.length).toBe(1);
    expect([...rest.skipped.keys()].join()).toMatch(/Queue full/);
  });

  it("skips invalid ZIPs and unsafe entries while still importing the next image", async () => {
    const zip = new JSZip();
    zip.file("oversized.png", new Uint8Array(10 * 1024 * 1024 + 1));
    zip.file("compressed.png", new Uint8Array(500000));
    const { added, skipped } = await readSelection([new File(["broken"], "bad.zip"), await archive(zip), image()], []);
    expect(added).toHaveLength(1);
    const reasons = [...skipped.keys()].join();
    expect(reasons).toMatch(/Could not read ZIP/);
    expect(reasons).toMatch(/exceeds 10 MB/);
    expect(reasons).toMatch(/Excessive ZIP compression/);
  });

  it("caps archive traversal and skips encrypted entries", async () => {
    const zip = new JSZip();
    zip.file("secret.png", png);
    for (let n = 0; n < 201; n++) zip.file(n + ".txt", "");
    const raw = await zip.generateAsync({ type: "nodebuffer" });
    raw[6] |= 1;
    raw[raw.indexOf(Buffer.from([80,75,1,2])) + 8] |= 1;
    const { added, skipped } = await readSelection([new File([raw], "files.zip")], []);
    expect(added).toHaveLength(0);
    expect([...skipped.keys()].join()).toMatch(/Encrypted ZIP entry.*entry limit/);
  });
});

it("exports private-by-default CSV with distinct pending, failed and no-signal states", () => {
  const base: CheckItem = { id: "1", note: "local", file: image('=PRIVATE,"test"\n.png'), status: "ready" };
  const rows: CheckItem[] = [base, { ...base, status: "failed", error: "Failed" }, {
    ...base, status: "complete", checkedAt: "2026-11-10T11:00:00Z",
    report: {
      c2pa: { type: "c2pa", outcome: "not_detected", validation_state: "invalid", issuer: "wrong", model: "hidden" },
      synthid: { type: "synthid", outcome: "not_detected" },
    },
  }];
  const csv = checkCsv(rows, false);
  expect(csv).not.toMatch(/PRIVATE|Filename|wrong|hidden/);
  const lines = csv.trim().split("\r\n");
  expect(lines.length).toBe(4);
  expect(lines[1]).toContain('"ready"');
  expect(lines[2]).not.toContain("not_detected");
  expect(lines[3]).toContain('"not_detected","invalid"');
  expect(checkCsv(rows, true)).toContain(`"'=PRIVATE,""test"" .png"`);
});

it("keeps client pacing aligned to the private limiter and parses both retry formats", () => {
  const binding = JSON.parse(readFileSync("workers/verification-limit/wrangler.jsonc", "utf8")).ratelimits[0];
  expect(binding.simple).toEqual({ period: 60, limit: checksPerMinute });
  expect(retrySeconds(null)).toBe(60);
  expect(retrySeconds("7")).toBe(7);
  expect(retrySeconds(new Date(Date.now() + 15000).toUTCString())).toBeGreaterThanOrEqual(14);
});
