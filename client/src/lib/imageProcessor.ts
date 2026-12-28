/**
 * BlankAI image cleaning engine (browser-only).
 *
 * Pipeline per file:
 *   1. Scan the original bytes for metadata containers (EXIF, GPS, XMP, IPTC,
 *      C2PA, PNG text chunks…) so the result lists what was really there.
 *   2. JPEG, PNG and WebP that keep their format: copy the file without its
 *      metadata (see metadataStrip.ts). The compressed picture is not touched,
 *      so pixels, animation, colour profile and orientation stay the same.
 *   3. Everything else (HEIC, AVIF, a chosen format, a smaller JPEG or WebP, or
 *      a file the copy step cannot follow): decode, draw onto a canvas and
 *      encode a new file. Canvas exports carry no metadata from the source.
 *   4. Re-scan the output bytes to verify that no metadata survived.
 *
 * What this does not do: it does not alter pixels to defeat invisible
 * watermarks such as SynthID. Those are part of the image content itself.
 */
import {
  detectFormat,
  residualFindings,
  scanMetadata,
  type MetadataFinding,
  type ProvenanceHints,
  type ScannedFormat,
  type ScanStatus,
} from "@/lib/metadataScan";
import { heicColourProfile, isAnimated, stripMetadata, tagPngWithProfile } from "@/lib/metadataStrip";

export type OutputFormat = "auto" | "jpeg" | "png" | "webp";
export type EncodedFormat = "jpeg" | "png" | "webp";

export interface ProcessOptions {
  format: OutputFormat;
  /** 0–1, used for JPEG and WebP. */
  quality: number;
}

export const DEFAULT_PROCESS_OPTIONS: ProcessOptions = { format: "auto", quality: 0.92 };

export interface ProcessedImageResult {
  originalName: string;
  cleanedName: string;
  blob: Blob;
  /** data: URI so iOS Safari long-press "Save to Photos" works. */
  downloadUrl: string;
  sizeBefore: number;
  sizeAfter: number;
  /** Positive when the output is smaller. */
  sizeChangePct: number;
  inputFormat: ScannedFormat;
  outputFormat: EncodedFormat;
  /** True when the compressed picture was copied unchanged. */
  lossless: boolean;
  /** 0–100 for a re-encoded JPEG or WebP, otherwise null. */
  quality: number | null;
  hashBefore: string;
  hashAfter: string;
  width: number;
  height: number;
  /** Everything the scan found in the original file. */
  found: MetadataFinding[];
  /** The part of `found` that is not in the output. */
  removed: MetadataFinding[];
  /** Display data carried over on purpose: colour profile and orientation. */
  kept: MetadataFinding[];
  /** Things the user should know about this copy, in plain words. */
  notes: string[];
  hints: ProvenanceHints;
  outputHints: ProvenanceHints;
  /** True when the output re-scan found no identifying metadata. */
  outputVerified: boolean;
  inputScanStatus: ScanStatus;
  outputScanStatus: ScanStatus;
  /** Anything the output re-scan still found (should be empty). */
  residual: MetadataFinding[];
  /** Set when the pixels were decoded from HEIC/AVIF and re-encoded. */
  convertedFrom?: string;
}

interface ProcessingDiagnostic {
  stage: "read" | "scan" | "strip" | "decode" | "encode" | "verify" | "export";
  source: ScannedFormat;
  mode: "unknown" | "lossless" | "reencode";
  pixels?: number;
}

/** One entry per input file, in the same order. */
export type BatchOutcome =
  | { file: File; result: ProcessedImageResult }
  | { file: File; error: string; diagnostic: ProcessingDiagnostic };

/** An error whose message is written for the person using the tool. */
class ImageProblem extends Error {}

export function describeImageError(error: unknown): string {
  return error instanceof ImageProblem
    ? error.message
    : "This image could not be processed. The file may be damaged or too large for this browser.";
}

const MIME: Record<EncodedFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const EXT: Record<EncodedFormat, string> = { jpeg: "jpg", png: "png", webp: "webp" };

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageProblem("The picture could not be opened. The file may be damaged."));
    };
    image.src = url;
  });
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  // Avoid allocating another full-resolution RGBA buffer on mobile.
  for (let y = 0; y < height; y += 128) {
    const { data } = ctx.getImageData(0, y, width, Math.min(128, height - y));
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
  }
  return false;
}

const TOO_LARGE = "This browser could not convert the picture. It may be too large.";

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new ImageProblem(TOO_LARGE))),
      mime,
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function pickTarget(source: ScannedFormat, requested: OutputFormat): EncodedFormat {
  if (requested !== "auto") return requested;
  // HEIC and AVIF cannot be encoded by browsers, so they become JPEG (or PNG
  // when the image has transparency, decided later).
  return source === "png" || source === "webp" ? source : "jpeg";
}

/**
 * True when the picture uses colours outside sRGB, as many phone photos do.
 * Such a picture is converted in Display P3 so those colours are not dulled.
 */
function usesWideColour(img: HTMLImageElement): boolean {
  const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d", { colorSpace: "display-p3", willReadFrequently: true });
  if (ctx?.getContextAttributes?.().colorSpace !== "display-p3") return false;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height, { colorSpace: "display-p3" });
  const linear = Array.from({ length: 256 }, (_, v) =>
    v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  // Slack for 8-bit rounding, so plain sRGB pictures are never counted.
  const outside = (value: number) => value < -0.02 || value > 1.02;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 255) continue;
    const r = linear[data[i]];
    const g = linear[data[i + 1]];
    const b = linear[data[i + 2]];
    // Linear Display P3 to linear sRGB.
    if (
      outside(1.2249 * r - 0.2249 * g) ||
      outside(-0.0421 * r + 1.0421 * g) ||
      outside(-0.0196 * r - 0.0786 * g + 1.0983 * b)
    ) return true;
  }
  return false;
}

async function decodeHeic(file: File, bytes: Uint8Array): Promise<HTMLImageElement> {
  // Safari opens HEIC itself, faster and with the right colours.
  const native = await loadImage(file).catch(() => null);
  if (native) return native;
  try {
    const { default: heic2any } = await import("heic2any");
    const converted = await heic2any({ blob: file, toType: "image/png" });
    const png = Array.isArray(converted) ? converted[0] : converted;
    const profile = typeof CompressionStream === "undefined" ? null : heicColourProfile(bytes);
    return await loadImage(profile ? await tagPngWithProfile(png, profile) : png);
  } catch {
    throw new ImageProblem("This HEIC photo could not be decoded here. Export it as JPG from your photo app and try again.");
  }
}

interface Encoded {
  blob: Blob;
  format: EncodedFormat;
  width: number;
  height: number;
}

/** Decode the picture, draw it onto a canvas and encode a new file. */
async function reencode(
  file: File,
  bytes: Uint8Array,
  source: ScannedFormat,
  options: ProcessOptions,
  diagnostic: ProcessingDiagnostic,
): Promise<Encoded> {
  const img = source === "heif" ? await decodeHeic(file, bytes) : await loadImage(file);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  diagnostic.stage = "encode";
  diagnostic.pixels = width * height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { colorSpace: usesWideColour(img) ? "display-p3" : "srgb" });
  if (!ctx) throw new ImageProblem(TOO_LARGE);

  let format = pickTarget(source, options.format);

  // Draw, then check transparency so JPEG output gets a white matte instead
  // of black where the source was transparent.
  ctx.drawImage(img, 0, 0);
  const mayHaveAlpha = source === "png" || source === "webp" || source === "avif";
  if (format === "jpeg" && mayHaveAlpha && hasTransparency(ctx, width, height)) {
    if (options.format === "auto") {
      format = "png";
    } else {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
  }

  let blob = await canvasToBlob(canvas, MIME[format], format === "png" ? undefined : options.quality);
  // Some browsers silently return PNG when they cannot encode the requested
  // type (for example WebP on older Safari). Report what we actually produced.
  const produced = (Object.keys(MIME) as EncodedFormat[]).find((key) => MIME[key] === blob.type);
  if (!produced) blob = await canvasToBlob(canvas, MIME.png);
  const encodedAs = produced ?? "png";
  // Safari adds EXIF dimensions and an empty Photoshop block to its exports.
  const own = stripMetadata(new Uint8Array(await blob.arrayBuffer()), encodedAs).bytes;
  if (own) blob = new Blob([own], { type: MIME[encodedAs] });
  return { blob, format: encodedAs, width, height };
}

/** Whether these options re-encode a file that already has the target format. */
export function asksForSmallerFile(options: ProcessOptions): boolean {
  return (
    (options.format === "jpeg" || options.format === "webp") &&
    options.quality < DEFAULT_PROCESS_OPTIONS.quality
  );
}

function cleanedFileName(originalName: string, format: EncodedFormat): string {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  return `${base}-clean.${EXT[format]}`;
}

export async function processImage(
  file: File,
  options: ProcessOptions = DEFAULT_PROCESS_OPTIONS,
  diagnostic: ProcessingDiagnostic = { stage: "read", source: "unknown", mode: "unknown" },
): Promise<ProcessedImageResult> {
  const originalBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(originalBuffer);
  diagnostic.stage = "scan";
  diagnostic.source = detectFormat(originalBytes);
  const [hashBefore, scanBefore] = await Promise.all([
    sha256Hex(originalBuffer),
    scanMetadata(file, originalBytes),
  ]);
  // Go by the file's content. Names and types are often wrong.
  const source = scanBefore.format;
  if (source === "unknown") throw new ImageProblem("This is not a JPG, PNG, WebP, HEIC or AVIF image.");

  const sameFormat = pickTarget(source, options.format) === source;
  diagnostic.stage = "strip";
  const stripped = stripMetadata(originalBytes, source);
  const lossless = sameFormat && !asksForSmallerFile(options) && stripped.bytes !== null;

  diagnostic.mode = lossless ? "lossless" : "reencode";
  diagnostic.stage = "decode";
  let encoded: Encoded;
  if (lossless) {
    const format = source as EncodedFormat;
    const blob = new Blob([stripped.bytes!], { type: MIME[format] });
    const { naturalWidth: width, naturalHeight: height } = await loadImage(blob);
    encoded = { blob, format, width, height };
  } else {
    encoded = await reencode(file, originalBytes, source, options, diagnostic);
  }
  const { blob, format, width, height } = encoded;

  const notes: string[] = [];
  if (stripped.truncated) {
    notes.push("The original file ends early, so part of the picture may be missing. Cleaning did not cause this.");
  }
  if (!stripped.truncated && !lossless && sameFormat && !asksForSmallerFile(options)) {
    notes.push("This file has an unusual structure, so the picture was re-encoded instead of copied.");
  }
  if (!lossless && isAnimated(originalBytes, source)) {
    notes.push("Only the first frame of the animation is in this copy.");
  }

  diagnostic.stage = "verify";
  diagnostic.pixels = width * height;
  const cleanBuffer = await blob.arrayBuffer();
  const [hashAfter, scanAfter] = await Promise.all([
    sha256Hex(cleanBuffer),
    scanMetadata(blob, new Uint8Array(cleanBuffer)),
  ]);
  diagnostic.stage = "export";
  const downloadUrl = await blobToDataUrl(blob);
  const residual = residualFindings(scanAfter);
  const kept = lossless ? scanAfter.findings.filter((finding) => !residual.includes(finding)) : [];

  return {
    originalName: file.name,
    cleanedName: cleanedFileName(file.name, format),
    blob,
    downloadUrl,
    sizeBefore: file.size,
    sizeAfter: blob.size,
    sizeChangePct: file.size ? Math.round(((file.size - blob.size) / file.size) * 100) : 0,
    inputFormat: source,
    outputFormat: format,
    lossless,
    quality: lossless || format === "png" ? null : Math.round(options.quality * 100),
    hashBefore,
    hashAfter,
    width,
    height,
    found: scanBefore.findings,
    removed: scanBefore.findings.filter(
      (finding) => !scanAfter.findings.some((left) => left.id === finding.id),
    ),
    kept,
    notes,
    hints: scanBefore.hints,
    outputHints: scanAfter.hints,
    inputScanStatus: scanBefore.status,
    outputScanStatus: scanAfter.status,
    outputVerified: scanAfter.status === "complete" && residual.length === 0,
    residual,
    convertedFrom: source === "heif" ? "HEIC" : source === "avif" ? "AVIF" : undefined,
  };
}

/** Clean every file. One that fails is reported and does not stop the others. */
export async function processImages(
  files: File[],
  options: ProcessOptions = DEFAULT_PROCESS_OPTIONS,
  onProgress?: (current: number, total: number) => void,
): Promise<BatchOutcome[]> {
  const outcomes: BatchOutcome[] = [];
  const started = performance.now();
  for (const file of files) {
    onProgress?.(outcomes.length, files.length);
    const diagnostic: ProcessingDiagnostic = { stage: "read", source: "unknown", mode: "unknown" };
    try {
      outcomes.push({ file, result: await processImage(file, options, diagnostic) });
    } catch (error) {
      outcomes.push({ file, error: describeImageError(error), diagnostic });
    }
  }
  onProgress?.(files.length, files.length);
  // Keep the progress panel on screen long enough to read (UI smoothing only;
  // the work itself is already finished).
  const elapsed = performance.now() - started;
  if (elapsed < 350) await new Promise((resolve) => setTimeout(resolve, 350 - elapsed));
  return outcomes;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
