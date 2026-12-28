import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanMetadata } from "../client/src/lib/metadataScan";
const text = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap(p => Array.from(p)));
const u32 = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
const box = (type: string, payload: Uint8Array) => join(u32(payload.length + 8), text(type), payload);
const uuid = new Uint8Array([0x63,0x32,0x70,0x61,0,0x11,0,0x10,0x80,0,0,0xaa,0,0x38,0x9b,0x71]);
const store = (id = uuid, label = "c2pa") => box("jumb", box("jumd", join(id, new Uint8Array([3]), text(label + "\0"))));
const segment = (payload: Uint8Array) => join(new Uint8Array([255,235,(payload.length+2) >>> 8,(payload.length+2)&255]),payload);
const jpeg = (...payloads: Uint8Array[]) => join(new Uint8Array([255,216]), ...payloads.map(segment), new Uint8Array([255,217]));
const packet = (payload: Uint8Array, seq = 1) => join(text("JP"),new Uint8Array([0,1]),u32(seq),payload);
const scan = (bytes: Uint8Array) => scanMetadata(new Blob([bytes]));
const pngChunk = (type: string, data: Uint8Array) => join(u32(data.length), text(type), data, new Uint8Array(4));
const png = (type: string, payload: Uint8Array) => join(new Uint8Array([137,80,78,71,13,10,26,10]), pngChunk(type, payload), pngChunk("IEND", new Uint8Array()));

describe("metadata scan states and provenance", () => {
  it("does not report unknown files as successfully scanned", async () => {
    expect((await scan(text("not an image"))).status).toBe("unsupported");
  });
  it("does not identify arbitrary APP11 text as C2PA", async () => {
    const result = await scan(jpeg(text("jumb c2pa OpenAI")));
    expect(result.hints.c2pa).toBe(false);
    expect(result.status).toBe("partial");
  });
  it("recognizes a C2PA store description without claiming signature validity", async () => {
    const result = await scan(jpeg(packet(store())));
    expect(result.status).toBe("complete");
    expect(result.hints.c2pa).toBe(true);
  });
  it("does not classify a different JUMBF UUID or label as C2PA", async () => {
    expect((await scan(jpeg(packet(store(new Uint8Array(16)))))).hints.c2pa).toBe(false);
    expect((await scan(jpeg(packet(store(uuid, "other"))))).hints.c2pa).toBe(false);
  });
  it("flags missing first fragments", async () => {
    const result = await scan(jpeg(packet(store(), 2)));
    expect(result.status).toBe("partial");
    expect(result.hints.c2pa).toBe(false);
  });
  it("marks truncated JPEG segments incomplete", async () => {
    expect((await scan(new Uint8Array([255,216,255,225,0,20,1]))).status).toBe("partial");
  });
  it("marks truncated PNG chunks incomplete", async () => {
    expect((await scan(join(new Uint8Array([137,80,78,71,13,10,26,10]), u32(100), text("tEXt")))).status).toBe("partial");
  });
  it("marks invalid RIFF size incomplete", async () => {
    expect((await scan(join(text("RIFF"),new Uint8Array([100,0,0,0]),text("WEBP")))).status).toBe("partial");
  });
  it("recognizes complete multi-segment stores and flags missing continuation data", async () => {
    const data = box("jumb", join(store().slice(8), box("free", new Uint8Array(80))));
    const first = packet(data.slice(0, 50));
    const last = packet(join(data.slice(0, 8), data.slice(50)), 2);
    expect((await scan(jpeg(first, last))).status).toBe("complete");
    expect((await scan(jpeg(first, last))).hints.c2pa).toBe(true);
    expect((await scan(jpeg(first))).status).toBe("partial");
  });
  it("keeps malformed EXIF visible while marking the scan incomplete", async () => {
    const bytes = jpeg(text("Exif\0\0bad"));
    bytes[3] = 0xe1;
    const result = await scan(bytes);
    expect(result.status).toBe("partial");
    expect(result.findings.some(f => f.id === "exif")).toBe(true);
  });
  it("distinguishes C2PA stores from arbitrary PNG provenance payloads", async () => {
    expect((await scan(png("caBX", store()))).hints.c2pa).toBe(true);
    expect((await scan(png("caBX", text("c2pa jumb")))).hints.c2pa).toBe(false);
  });
  it.each([
    ["zTXt", "Comment\0\0", "png-text"],
    ["iTXt", "XML:com.adobe.xmp\0\x01\0\0\0", "xmp"],
  ])("marks unread compressed %s text partial and keeps its container finding", async (type, prefix, id) => {
    const payload = join(text(prefix), deflateSync(text("trainedAlgorithmicMedia")));
    const result = await scan(png(type, payload));
    expect(result.status).toBe("partial");
    expect(result.findings.some(f => f.id === id)).toBe(true);
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  const xmp = (fields: string, attrs = "") => scan(png("iTXt", text(
    'XML:com.adobe.xmp\0\0\0\0\0<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:iptc="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">' +
    `<rdf:Description ${attrs}>${fields}</rdf:Description></rdf:RDF>`,
  )));
  const note = "<dc:description>ChatGPT trainedAlgorithmicMedia</dc:description>";
  it.each([note, "<!-- <iptc:DigitalSourceType>trainedAlgorithmicMedia</iptc:DigitalSourceType> -->",
    "<dc:DigitalSourceType>trainedAlgorithmicMedia</dc:DigitalSourceType>",
    "<iptc:DigitalSourceType>not-trainedAlgorithmicMedia</iptc:DigitalSourceType>"])("ignores non-declarations %s", async field => {
    const result = await xmp(field);
    expect(result.hints.aiSourceType).toBeUndefined();
    expect(result.hints.aiTools).toEqual([]);
  });
  it("preserves camera capture when a description mentions an AI code", async () => {
    const result = await xmp(note, 'iptc:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture"');
    expect(result.hints.digitalCapture).toBe(true);
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  it.each([
    ["<iptc:DigitalSourceType>trainedAlgorithmicMedia</iptc:DigitalSourceType>", "", "trainedAlgorithmicMedia"],
    ['<iptc:DigitalSourceType rdf:resource="https://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/>', "", "trainedAlgorithmicMedia"],
    [note, 'iptc:DigitalSourceType="compositeWithTrainedAlgorithmicMedia"', "compositeWithTrainedAlgorithmicMedia"],
  ])("reads only the structured source field %s %s", async (fields, attrs, expected) => {
    const result = await xmp(fields, attrs);
    expect(result.status).toBe("complete");
    expect(result.hints.aiSourceType).toBe(expected);
  });
  it("ignores a code in an unrelated manifest box", async () => {
    const data = box("jumb", join(store().slice(8), box("free", text("trainedAlgorithmicMedia"))));
    expect((await scan(png("caBX", data))).hints.aiSourceType).toBeUndefined();
  });
  it("reads the action from the real OpenAI manifest", async () => {
    const result = await scan(readFileSync("client/public/examples/ai-label-crane.png"));
    expect(result.hints.c2paMentions).toContain("OpenAI");
    expect(result.hints.aiSourceType).toBe("trainedAlgorithmicMedia");
  });
  it("keeps the source when an action spans JPEG fragments", async () => {
    const image = readFileSync("client/public/examples/ai-label-crane.png");
    const offset = image.indexOf("caBX") + 4;
    const data = image.subarray(offset, offset + image.readUInt32BE(offset));
    const split = data.indexOf("trainedAlgorithmicMedia") + 6;
    const first = packet(data.subarray(0, split));
    const last = packet(join(data.subarray(0, 8), data.subarray(split)), 2);
    const result = await scan(jpeg(first, last));
    expect(result.status).toBe("complete");
    expect(result.hints.aiSourceType).toBe("trainedAlgorithmicMedia");
    const missing = await scan(jpeg(first));
    expect(missing.status).toBe("partial");
    expect(missing.hints.aiSourceType).toBeUndefined();
  });
  it("ignores an earlier manifest and a current action missing from the claim", async () => {
    const image = readFileSync("client/public/examples/ai-label-crane.png");
    const offset = image.indexOf("caBX") + 4;
    const data = image.subarray(offset, offset + image.readUInt32BE(offset));
    const descEnd = 8 + data.readUInt32BE(8);
    const old = data.subarray(descEnd);
    const current = Buffer.from(old);
    current.write("other", current.lastIndexOf("c2pa.actions.v2"));
    const result = await scan(png("caBX", box("jumb", join(data.subarray(8, descEnd), old, current))));
    expect(result.status).toBe("complete");
    expect(result.hints.c2pa).toBe(true);
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  it("keeps Apple editor credits distinct from source declarations", async () => {
    const result = await xmp("", 'xmlns:ps="http://ns.adobe.com/photoshop/1.0/" ps:Credit="Apple Photos Clean Up"');
    expect(result.hints.aiTools).toEqual(["Apple Photos Clean Up"]);
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  it("does not turn a PNG comment into a workflow or a source", async () => {
    const result = await scan(png("tEXt", text("Comment\0ChatGPT compositeWithTrainedAlgorithmicMedia")));
    expect(result.hints.aiTools).toEqual([]);
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  it("treats broken XMP as incomplete without guessing from text", async () => {
    const result = await xmp("<iptc:DigitalSourceType>trainedAlgorithmicMedia");
    expect(result.status).toBe("partial");
    expect(result.hints.aiSourceType).toBeUndefined();
  });
  it("keeps HEIF fallback coverage explicitly partial", async () => {
    expect((await scan(box("ftyp",join(text("heic"),new Uint8Array(4),text("heic"))))).status).toBe("partial");
  });
});
