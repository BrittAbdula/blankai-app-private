import { describe, expect, it } from "vitest";
import { scanVideo, cleanVideo } from "../client/src/lib/videoMetadata";

const text = (s: string) => Buffer.from(s, "latin1");
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const box = (id: string, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), text(id), body]);
};
const ftyp = box("ftyp", text("isom"), u32(0));
const media = box("mdat", text("location ©xyz +11.00-022.00/ trainedAlgorithmicMedia"));
const track = (type = "vide") => box("trak", box("mdia", box("hdlr", Buffer.alloc(8), text(type), Buffer.alloc(12))));
const movie = (...extra: Buffer[]) => box("moov", track(), ...extra);
const gps = box("©xyz", text("+12.3456+023.4567/"));
const bytes = async (file: Blob) => Buffer.from(await file.arrayBuffer());
const file = (...parts: Buffer[]) => new Blob([ftyp, movie(...parts), media]);

describe("MP4 and QuickTime metadata", () => {
  it("keeps media bytes and offsets, editing only requested fields", async () => {
    const input = file(box("udta", gps, box("©too", text("Editor"))));
    const scan = await scanVideo(input);
    expect(scan.fields.map(f => f.key)).toEqual(["location", "software"]);
    const out = await cleanVideo(input, scan, ["location"]);
    const data = await bytes(out.file);
    expect(out.scan.fields.map(f => f.key)).toEqual(["software"]);
    expect(data.length).toBe(input.size);
    expect(data.subarray(-media.length)).toEqual(media);
    expect(data.includes(text("+12.3456"))).toBe(false);
    expect(data.includes(text("Editor"))).toBe(true);
    expect((await bytes(input)).includes(gps)).toBe(true);
  });

  it.each([0, 4])("handles MOV keys and numeric ilst entries with %i meta prefix bytes", async prefix => {
    const key = (name: string) => box("mdta", text("com.apple.quicktime." + name));
    const item = (id: number, value: string) => box(u32(id).toString("latin1"), box("data", u32(1), u32(0), text(value)));
    const meta = box("meta", Buffer.alloc(prefix),
      box("keys", u32(0), u32(2), key("model"), key("location.ISO6709")),
      box("ilst", item(1, "TestPhone"), item(2, "+12.3456+023.4567/")));
    const input = new Blob([box("ftyp", text("qt  "), u32(0)), media, movie(meta)]);
    const scan = await scanVideo(input);
    expect(scan.format).toBe("mov");
    expect(scan.fields.find(f => f.key === "location")?.value).toContain("+12.3456");
    const out = await cleanVideo(input, scan, ["location"]);
    expect(out.scan.fields.map(f => f.value)).toEqual(["TestPhone"]);
    expect((await bytes(out.file)).includes(text("+12.3456"))).toBe(false);
  });

  it.each([0, 1])("clears header dates without changing the version %i duration or matrix", async version => {
    const stamp = Buffer.alloc(version ? 16 : 8, 1);
    const rest = Buffer.alloc(100, 5);
    const input = file(box("mvhd", Buffer.from([version,0,0,0]), stamp, rest));
    const out = await cleanVideo(input, await scanVideo(input), ["date"]);
    expect(out.scan.fields).toEqual([]);
    expect((await bytes(out.file)).includes(Buffer.concat([Buffer.alloc(stamp.length), rest]))).toBe(true);
  });

  it("reads structured XMP declarations and recognizes only specific UUIDs", async () => {
    const xmp = text('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description ' +
      'xmlns:i="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" i:DigitalSourceType="trainedAlgorithmicMedia" ' +
      'xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="12,00N"/></rdf:RDF>');
    const other = box("uuid", Buffer.alloc(16), text("c2pa"));
    const input = new Blob([ftyp, box("uuid", Buffer.from("d8fec3d61b0e483c92975828877ec481","hex"), text("unreadable")),
      other, movie(box("udta", box("XMP_", xmp))), media]);
    const scan = await scanVideo(input);
    expect(scan.fields.map(f => f.key)).toEqual(["c2pa", "xmp"]);
    expect(scan.sources).toEqual(["trainedAlgorithmicMedia"]);
    expect(scan.xmpLocation).toBe(true);
    const out = await cleanVideo(input, scan, ["xmp", "c2pa"]);
    expect(out.scan.sources).toEqual([]);
    expect(out.scan.fields).toEqual([]);
    expect((await bytes(out.file)).includes(other)).toBe(true);
  });

  it("skips extended-size media, including a final size-zero box", async () => {
    const input = new Blob([ftyp, u32(1), text("mdat"), u32(0), u32(20), text("abcd"),
      movie(box("udta", gps)), u32(0), text("mdat"), text("tail")]);
    const out = await cleanVideo(input, await scanVideo(input), ["location"]);
    expect((await bytes(out.file)).subarray(-4).toString()).toBe("tail");
  });

  it.each([box("mvex"), track("meta")])("refuses to edit unsupported tracks or fragments", async extra => {
    const input = file(extra, box("udta", gps));
    const scan = await scanVideo(input);
    expect(scan.readOnly).toBeTruthy();
    await expect(cleanVideo(input, scan, ["location"])).rejects.toThrow();
  });

  it.each([new Blob([text("not a movie")]), new Blob([ftyp, box("moov", track("soun")), media]),
    file(box("udta", u32(999), text("loci"))), new Blob([ftyp, movie(), media, u32(2)]),
    new Blob([ftyp, movie(), box("mdat")])])("rejects malformed or non-video input", async input => {
    await expect(scanVideo(input)).rejects.toThrow();
  });
});

describe("video AI provenance", () => {
  it("uses the active credential's actions and reports trust separately from AI use", async () => {
    const { credentialDetails } = await import("../client/src/lib/videoCredentials");
    const action = (action: string) => ({
      label: "c2pa.actions.v2",
      data: { actions: [{ action, digitalSourceType: "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" }] },
    });
    const report = credentialDetails({
      active_manifest: "current",
      validation_state: "Valid",
      manifests: {
        ingredient: { assertions: [action("c2pa.created")] },
        current: { assertions: [
          { label: "example.caption", data: action("c2pa.created").data },
          action("c2pa.edited"),
        ] },
      },
    });
    expect(report.sources).toEqual(["generativeEdit"]);
    expect(report.state).toBe("Valid");
  });

  it("does not verify an oversized file or imply an absent credential", async () => {
    const { checkCredential } = await import("../client/src/lib/videoCredentials");
    expect(await checkCredential({ size: 1_000_000_001 } as Blob, "mov")).toEqual({ state: "large" });
  });

  it("recognizes a 3GPP GPS value and ignores fake source names inside movie data", async () => {
    const input = file(box("udta", box("loci", Buffer.alloc(8), u32(23 * 65536), u32(12 * 65536), Buffer.alloc(4))));
    const scan = await scanVideo(input);
    expect(scan.fields[0].value).toBe("12.00000, 23.00000");
    expect(scan.sources).toEqual([]);
  });
});
