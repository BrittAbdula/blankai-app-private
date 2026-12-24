/**
 * metadataStrip: takes metadata out of JPEG, PNG and WebP files without
 * touching the compressed picture.
 *
 * Each walker copies an allow-list of parts and drops the rest, so an unknown
 * metadata container is removed too. What stays is what a viewer needs to show
 * the same picture: image data, animation frames, colour data and, when the
 * photo relies on it, a rebuilt EXIF block holding the orientation tag only.
 *
 * A walker gives no bytes when the structure is not one it can follow with
 * certainty. The caller then re-encodes the picture instead.
 */
import { readExifOrientation, type ScannedFormat } from "@/lib/metadataScan";

export interface StripResult {
  bytes: Uint8Array | null;
  /** The source ends before the picture does, so part of it may be missing. */
  truncated: boolean;
}

const UNSUPPORTED: StripResult = { bytes: null, truncated: false };
const CUT_OFF: StripResult = { bytes: null, truncated: true };

function text(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...Array.from(bytes.subarray(start, start + length)));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** A 26-byte big-endian TIFF block whose only entry is the orientation tag. */
function orientationTiff(orientation: number): Uint8Array {
  return new Uint8Array([
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, // header, IFD0 at byte 8
    0, 1, // one entry
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
    0, 0, 0, 0, // no next IFD
  ]);
}

// ─── JPEG ──────────────────────────────────────────────────────────────────────

function keepJpegSegment(marker: number, bytes: Uint8Array, start: number): boolean {
  if (marker === 0xfe) return false; // comment
  if (marker < 0xe0 || marker > 0xef) return true; // tables, frame and scan headers
  if (marker === 0xe0) return text(bytes, start, 5) === "JFIF\0";
  if (marker === 0xe2) return text(bytes, start, 12) === "ICC_PROFILE\0";
  // Adobe APP14 says how the colour channels are stored. Without it, CMYK and
  // RGB JPEGs decode with the wrong colours.
  if (marker === 0xee) return text(bytes, start, 5) === "Adobe";
  return false;
}

function stripJpeg(bytes: Uint8Array): StripResult {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [];
  let orientation = 1;
  let sawScan = false;
  let ended = false;
  let i = 2;

  while (i + 2 <= bytes.length) {
    if (bytes[i] !== 0xff) return UNSUPPORTED;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; } // fill byte
    if (marker === 0xd9) { ended = true; break; }
    // Reserved codes mean damaged data. Decoders may recover from it, we cannot.
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8) || (marker >= 0xf0 && marker !== 0xfe)) return UNSUPPORTED;
    if (i + 4 > bytes.length) break;
    const next = i + 2 + view.getUint16(i + 2);
    if (next < i + 4) return UNSUPPORTED;
    if (next > bytes.length) break;

    const start = i + 4;
    if (marker === 0xe1 && text(bytes, start, 5) === "Exif\0") {
      orientation = readExifOrientation(bytes, start + 6, next - start - 6) ?? orientation;
    } else if (marker === 0xe0 && text(bytes, start, 5) === "JFIF\0" && next - start > 14) {
      // JFIF may hold a small uncompressed copy of the picture. Keep the header only.
      const header = bytes.slice(i, start + 14);
      viewOf(header).setUint16(2, 16);
      header[16] = header[17] = 0;
      parts.push(header);
    } else if (keepJpegSegment(marker, bytes, start)) {
      parts.push(bytes.subarray(i, next));
    }
    i = next;

    if (marker === 0xda) {
      // Compressed data runs until a marker other than a stuffed zero or a
      // restart. Progressive files have more tables and scans after it.
      sawScan = true;
      let end = i;
      for (;;) {
        end = bytes.indexOf(0xff, end);
        if (end < 0 || end + 1 >= bytes.length) { end = bytes.length; break; }
        const code = bytes[end + 1];
        if (code === 0x00 || (code >= 0xd0 && code <= 0xd7)) { end += 2; continue; }
        if (code === 0xff) { end++; continue; }
        break;
      }
      parts.push(bytes.subarray(i, end));
      i = end;
    }
  }
  if (!sawScan) return CUT_OFF;

  const head: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  // JFIF asks to come first, so the orientation block goes right after it.
  if (parts[0][1] === 0xe0) head.push(parts.shift()!);
  if (orientation !== 1) {
    const tiff = orientationTiff(orientation);
    head.push(new Uint8Array([0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0]), tiff);
  }
  // Anything after the end marker (second photo, gain map, motion video) is left out.
  return { bytes: concat([...head, ...parts, new Uint8Array([0xff, 0xd9])]), truncated: !ended };
}

// ─── PNG ───────────────────────────────────────────────────────────────────────

const PNG_KEEP = new Set([
  "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "bKGD", "hIST",
  "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "mDCV", "mDCv", "cLLI", "cLLi", "sBIT",
  "pHYs", // print size
  "acTL", "fcTL", "fdAT", // animation
]);
const PNG_COLOUR = new Set(["gAMA", "cHRM", "sRGB", "iCCP", "cICP"]);

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = viewOf(chunk);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(data.length + 8, crc32(chunk.subarray(4, data.length + 8)));
  return chunk;
}

function stripPng(bytes: Uint8Array): StripResult {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= bytes.length) {
    const next = i + 12 + view.getUint32(i);
    const type = text(bytes, i + 4, 4);
    if (next > bytes.length) break;
    if (PNG_KEEP.has(type)) {
      parts.push(bytes.subarray(i, next));
    } else if (type === "eXIf") {
      const orientation = readExifOrientation(bytes, i + 8, next - i - 12) ?? 1;
      if (orientation !== 1) parts.push(pngChunk("eXIf", orientationTiff(orientation)));
    } else if (type[0] <= "Z") {
      return UNSUPPORTED; // an unknown chunk that decoders are not allowed to skip
    }
    if (type === "IEND") return { bytes: concat(parts), truncated: false };
    i = next;
  }
  return CUT_OFF;
}

/**
 * Replace a PNG's colour information with an ICC profile. The HEIC decoder
 * returns the photo's own colour values without saying which colour space they
 * are in; this puts the photo's profile back so the browser converts correctly.
 */
export async function tagPngWithProfile(png: Blob, profile: Uint8Array): Promise<Blob> {
  const bytes = new Uint8Array(await png.arrayBuffer());
  const view = viewOf(bytes);
  const deflated = new Blob([profile]).stream().pipeThrough(new CompressionStream("deflate"));
  const data = new Uint8Array(await new Response(deflated).arrayBuffer());
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  for (let i = 8; i + 12 <= bytes.length; ) {
    const next = i + 12 + view.getUint32(i);
    const type = text(bytes, i + 4, 4);
    if (!PNG_COLOUR.has(type)) parts.push(bytes.subarray(i, next));
    // iCCP layout: profile name, zero, compression method 0, deflated profile.
    if (type === "IHDR") parts.push(pngChunk("iCCP", concat([new Uint8Array([0x49, 0x43, 0x43, 0, 0]), data])));
    i = next;
  }
  return new Blob([concat(parts)], { type: "image/png" });
}

// ─── WebP ──────────────────────────────────────────────────────────────────────

const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);
const VP8X_EXIF = 0x08;
const VP8X_XMP = 0x04;

function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(8 + data.length + (data.length % 2));
  for (let i = 0; i < 4; i++) chunk[i] = type.charCodeAt(i);
  viewOf(chunk).setUint32(4, data.length, true);
  chunk.set(data, 8);
  return chunk;
}

/** Copy the allowed chunks between two offsets, or null if one runs past the end. */
function filterWebpChunks(bytes: Uint8Array, from: number, to: number, onExif: (start: number, size: number) => void): Uint8Array[] | null {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [];
  for (let i = from; i < to; ) {
    if (i + 8 > to) return null;
    const type = text(bytes, i, 4);
    const size = view.getUint32(i + 4, true);
    const start = i + 8;
    if (start + size > to) return null;
    if (type === "ANMF") {
      // An animation frame is a 16-byte header followed by its own chunks.
      if (size < 16) return null;
      const inner = filterWebpChunks(bytes, start + 16, start + size, () => {});
      if (!inner) return null;
      parts.push(webpChunk(type, concat([bytes.subarray(start, start + 16), ...inner])));
    } else if (WEBP_KEEP.has(type)) {
      parts.push(webpChunk(type, bytes.subarray(start, start + size)));
    } else if (type === "EXIF") {
      onExif(start, size);
    }
    i = start + size + (size % 2);
  }
  return parts;
}

function stripWebp(bytes: Uint8Array): StripResult {
  if (bytes.length < 20) return CUT_OFF;
  const end = 8 + viewOf(bytes).getUint32(4, true);
  if (end > bytes.length) return CUT_OFF;
  let orientation = 1;
  const parts = filterWebpChunks(bytes, 12, end, (start, size) => {
    const offset = text(bytes, start, 5) === "Exif\0" ? 6 : 0;
    orientation = readExifOrientation(bytes, start + offset, size - offset) ?? orientation;
  });
  if (!parts?.length) return UNSUPPORTED;

  // Only the extended header can announce EXIF, so simple files have no orientation.
  if (text(parts[0], 0, 4) === "VP8X") {
    parts[0][8] &= ~(VP8X_EXIF | VP8X_XMP);
    if (orientation !== 1) {
      parts[0][8] |= VP8X_EXIF;
      parts.push(webpChunk("EXIF", orientationTiff(orientation)));
    }
  }
  const header = bytes.slice(0, 12);
  viewOf(header).setUint32(4, 4 + parts.reduce((sum, part) => sum + part.length, 0), true);
  return { bytes: concat([header, ...parts]), truncated: false };
}

// ─── Entry points ──────────────────────────────────────────────────────────────

export function stripMetadata(bytes: Uint8Array, format: ScannedFormat): StripResult {
  if (format === "jpeg") return stripJpeg(bytes);
  if (format === "png") return stripPng(bytes);
  if (format === "webp") return stripWebp(bytes);
  return UNSUPPORTED;
}

/** True when converting this file to another format would drop its animation. */
export function isAnimated(bytes: Uint8Array, format: ScannedFormat): boolean {
  if (format === "webp") return text(bytes, 12, 4) === "VP8X" && (bytes[20] & 0x02) !== 0;
  if (format === "avif") return text(bytes, 8, 4) === "avis";
  if (format !== "png") return false;
  const view = viewOf(bytes);
  for (let i = 8; i + 8 <= bytes.length; i += 12 + view.getUint32(i)) {
    const type = text(bytes, i + 4, 4);
    if (type === "acTL") return true;
    if (type === "IDAT") return false; // acTL has to come before the image data
  }
  return false;
}

/** The ICC profile stored in a HEIC file's colour box, if there is one. */
export function heicColourProfile(bytes: Uint8Array): Uint8Array | null {
  const view = viewOf(bytes);
  // The colour box sits in the metadata at the start of the file.
  const limit = Math.min(bytes.length - 12, 1_000_000);
  for (let i = 4; i < limit; i++) {
    if (bytes[i] !== 0x63 || text(bytes, i, 8) !== "colrprof") continue;
    const size = view.getUint32(i - 4);
    const end = i - 4 + size;
    if (size < 140 || end > bytes.length || text(bytes, i + 8 + 36, 4) !== "acsp") continue;
    return bytes.slice(i + 8, end);
  }
  return null;
}
