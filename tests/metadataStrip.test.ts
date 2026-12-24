import { describe, expect, it } from "vitest";
import { residualFindings, scanMetadata } from "../client/src/lib/metadataScan";
import { heicColourProfile, isAnimated, stripMetadata } from "../client/src/lib/metadataStrip";

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: (Uint8Array | number[])[]) => new Uint8Array(parts.flatMap((p) => Array.from(p)));
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => u32(n).reverse();
const has = (bytes: Uint8Array, needle: Uint8Array | string) =>
  Buffer.from(bytes).includes(Buffer.from(typeof needle === "string" ? text(needle) : needle));
const report = async (bytes: Uint8Array) => {
  const scan = await scanMetadata(new Blob([bytes]));
  return { status: scan.status, ids: scan.findings.map((f) => f.id).sort(), residual: residualFindings(scan).map((f) => f.id) };
};

/** Little-endian TIFF with a camera make, an orientation and a GPS latitude. */
const tiff = (orientation: number) => join(
  text("II"), [42, 0, 8, 0, 0, 0], [3, 0],
  [0x0f, 1, 2, 0, 4, 0, 0, 0], text("Cam\0"),
  [0x12, 1, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0],
  [0x25, 0x88, 4, 0, 1, 0, 0, 0, 50, 0, 0, 0], [0, 0, 0, 0],
  [1, 0], [2, 0, 5, 0, 3, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0],
);

// ─── JPEG ──────────────────────────────────────────────────────────────────────
const seg = (marker: number, payload: Uint8Array | number[]) =>
  join([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 255], payload);
const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const jfif = (thumb: number[] = []) => seg(0xe0, join(text("JFIF\0"), [1, 1, 0, 0, 1, 0, 1, thumb.length ? 1 : 0, thumb.length ? 1 : 0], thumb));
const icc = seg(0xe2, join(text("ICC_PROFILE\0"), [1, 1], text("profile data")));
const adobe = seg(0xee, join(text("Adobe"), [0, 100, 0, 0, 0, 0, 1]));
const exif = (orientation: number) => seg(0xe1, join(text("Exif\0\0"), tiff(orientation)));
const xmp = seg(0xe1, text('http://ns.adobe.com/xap/1.0/\0<x CreatorTool="Editor"/>'));
const table = seg(0xc4, [1, 2, 3]);
const trickyTable = seg(0xc4, [7, 0xff, 0xd9, 7]); // looks like an end marker
const sos = seg(0xda, [1, 1, 0, 0, 63, 0]);
const scan1 = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const scan2 = [0x78, 0xff, 0x00, 0x9a];

describe("JPEG cleaning", () => {
  const picture = join(table, sos, scan1, trickyTable, sos, scan2);
  const dirty = join(
    SOI, jfif([9, 9, 9]), exif(6), xmp, icc, adobe,
    seg(0xe2, join(text("MPF\0"), [1, 2])), seg(0xed, text("Photoshop 3.0\0")), seg(0xfe, text("a comment")),
    table, sos, scan1, seg(0xfe, text("late comment")), trickyTable, sos, scan2, EOI,
    SOI, exif(1), EOI,
  );

  it("keeps the picture, colour data and orientation and drops everything else", async () => {
    const { bytes, truncated } = stripMetadata(dirty, "jpeg");
    expect(truncated).toBe(false);
    expect(Array.from(bytes!.subarray(-picture.length - 2))).toEqual(Array.from(join(picture, EOI)));
    expect(has(bytes!, icc) && has(bytes!, adobe)).toBe(true);
    for (const gone of ["Cam", "CreatorTool", "MPF", "Photoshop", "comment", "\x09\x09\x09"]) expect(has(bytes!, gone)).toBe(false);
    expect(await report(bytes!)).toEqual({ status: "complete", ids: ["icc", "orientation"], residual: [] });
  });

  it("adds no orientation tag to an upright photo and leaves a clean file unchanged", () => {
    expect(has(stripMetadata(join(SOI, jfif(), exif(1), picture, EOI), "jpeg").bytes!, "Exif")).toBe(false);
    const clean = join(SOI, jfif(), icc, picture, EOI);
    expect(Array.from(stripMetadata(clean, "jpeg").bytes!)).toEqual(Array.from(clean));
  });

  it("finds metadata placed between scans and data after the end marker", async () => {
    expect((await report(dirty)).ids).toContain("trailer");
    expect((await report(join(SOI, table, sos, scan1, seg(0xfe, text("late")), sos, scan2, EOI))).ids).toEqual(["comment"]);
    expect((await report(join(SOI, picture, EOI, [0, 0, 0]))).ids).toEqual([]);
  });

  it("does not mistake a fuller EXIF block for a lone orientation tag", async () => {
    expect((await report(join(SOI, exif(6), picture, EOI))).residual).toContain("gps");
  });

  it("reports a file that ends early and refuses one it cannot follow", () => {
    const cut = stripMetadata(join(SOI, table, sos, scan1), "jpeg");
    expect(cut.truncated).toBe(true);
    expect(Array.from(cut.bytes!.subarray(-2))).toEqual(EOI);
    expect(stripMetadata(join(SOI, [1, 2, 3], picture, EOI), "jpeg").bytes).toBeNull();
    expect(stripMetadata(join(SOI, table, sos, [1, 0xff, 0x37, 0, 4, 1, 1], EOI), "jpeg").bytes).toBeNull();
  });
});

// ─── PNG ───────────────────────────────────────────────────────────────────────
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const chunk = (type: string, data: Uint8Array | number[] = []) => join(u32(data.length), text(type), data, [1, 2, 3, 4]);

describe("PNG cleaning", () => {
  const kept = [
    chunk("IHDR", new Uint8Array(13)), chunk("iCCP", text("p\0\0x")), chunk("acTL", new Uint8Array(8)),
    chunk("fcTL", new Uint8Array(26)), chunk("IDAT", [1, 2, 3]), chunk("fdAT", [4, 5, 6]), chunk("IEND"),
  ];

  it("copies image and animation chunks byte for byte", async () => {
    const dirty = join(
      PNG, kept[0], chunk("tEXt", text("parameters\0a cat")), kept[1], chunk("tIME", new Uint8Array(7)), kept[2], kept[3],
      chunk("zTXt", text("k\0\0z")), kept[4], kept[5], chunk("caBX", text("c2pa")), kept[6], text("appended"),
    );
    expect((await report(dirty)).ids).toContain("trailer");
    const { bytes } = stripMetadata(dirty, "png");
    expect(Array.from(bytes!)).toEqual(Array.from(join(PNG, ...kept)));
    expect(await report(bytes!)).toEqual({ status: "complete", ids: ["icc"], residual: [] });
    expect(isAnimated(dirty, "png")).toBe(true);
  });

  it("rebuilds EXIF with the orientation only and a valid checksum", async () => {
    const { bytes } = stripMetadata(join(PNG, kept[0], chunk("eXIf", tiff(8)), kept[4], kept[6]), "png");
    expect(has(bytes!, "Cam")).toBe(false);
    expect((await report(bytes!)).ids).toEqual(["orientation"]);
    const at = Buffer.from(bytes!).indexOf("eXIf");
    const { crc32 } = await import("node:zlib");
    expect(Buffer.from(bytes!).readUInt32BE(at + 4 + 26)).toBe(crc32(bytes!.subarray(at, at + 4 + 26)));
  });

  it("refuses unknown critical chunks and reports missing data", () => {
    expect(stripMetadata(join(PNG, chunk("CgBI"), ...kept), "png")).toEqual({ bytes: null, truncated: false });
    expect(stripMetadata(join(PNG, kept[0], kept[4]), "png")).toEqual({ bytes: null, truncated: true });
  });
});

// ─── WebP ──────────────────────────────────────────────────────────────────────
const riff = (type: string, data: Uint8Array | number[]) => join(text(type), u32le(data.length), data, data.length % 2 ? [0] : []);
const webp = (...chunks: Uint8Array[]) => {
  const body = join(...chunks);
  return join(text("RIFF"), u32le(body.length + 4), text("WEBP"), body);
};

describe("WebP cleaning", () => {
  const flags = (value: number) => riff("VP8X", [value, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
  const frame = (...inner: Uint8Array[]) => riff("ANMF", join(new Uint8Array(16), ...inner));
  const image = riff("VP8 ", [1, 2, 3]);

  it("keeps frames and colour, clears the flags and looks inside frames", async () => {
    const dirty = join(
      webp(flags(0x2e), riff("ICCP", text("prof")), riff("ANIM", new Uint8Array(6)), frame(image, riff("XMP ", text("hidden"))), frame(image),
        riff("EXIF", tiff(1)), riff("XMP ", text("<x/>")), riff("C2PA", text("store"))),
      text("tail"),
    );
    const { bytes } = stripMetadata(dirty, "webp");
    expect(Array.from(bytes!)).toEqual(Array.from(
      webp(flags(0x22), riff("ICCP", text("prof")), riff("ANIM", new Uint8Array(6)), frame(image), frame(image)),
    ));
    expect(await report(bytes!)).toEqual({ status: "complete", ids: ["icc"], residual: [] });
    expect(isAnimated(dirty, "webp")).toBe(true);
  });

  it("keeps the orientation of a rotated photo", async () => {
    const { bytes } = stripMetadata(webp(flags(0x0c), image, riff("EXIF", join(text("Exif\0\0"), tiff(6))), riff("XMP ", text("<x/>"))), "webp");
    expect(bytes![20]).toBe(0x08);
    expect(await report(bytes!)).toEqual({ status: "complete", ids: ["orientation"], residual: [] });
  });

  it("reports a file that ends early", () => {
    expect(stripMetadata(webp(image).subarray(0, 21), "webp")).toEqual({ bytes: null, truncated: true });
  });
});

describe("HEIC colour profile", () => {
  it("returns the profile from the colour box and ignores look-alikes", () => {
    const profile = new Uint8Array(160);
    profile.set(text("acsp"), 36);
    const box = join(u32(profile.length + 12), text("colrprof"), profile);
    expect(Array.from(heicColourProfile(join(new Uint8Array(40), box, new Uint8Array(40)))!)).toEqual(Array.from(profile));
    expect(heicColourProfile(join(new Uint8Array(40), text("colrprof"), new Uint8Array(400)))).toBeNull();
  });
});
