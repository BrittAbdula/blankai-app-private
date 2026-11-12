import { assertExtensionImageSupported, convertHeicToJpegFile, isHeicLike } from "@extension/lib/imagePreview";
import { residualFindings, scanMetadata, type ScanStatus } from "@blankai-core/lib/metadataScan";

export interface ProcessedImageResult {
  originalName: string;
  cleanedName: string;
  blob: Blob;
  downloadUrl: string;
  sizeBefore: number;
  sizeAfter: number;
  sizeReductionPct: number;
  quality: number | null;
  outputFormat: "jpeg" | "png" | "webp";
  inputScanStatus: ScanStatus;
  hashBefore: string;
  hashAfter: string;
  metadataRemoved: string[];
  width: number;
  height: number;
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray, (value) => value.toString(16).padStart(2, "0")).join("");
}

async function loadImage(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("This image format cannot be decoded in the extension."));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function processImage(file: File): Promise<ProcessedImageResult> {
  assertExtensionImageSupported(file);

  // Scan the original bytes (before any HEIC conversion) so the report lists
  // what the user's file really contained.
  const scanBefore = await scanMetadata(file);
  const metadataRemoved = scanBefore.findings.map((finding) =>
    finding.detail ? `${finding.label} (${finding.detail})` : finding.label,
  );

  let workFile = file;
  if (isHeicLike(file)) {
    workFile = await convertHeicToJpegFile(file, 0.95);
  }

  const originalBuffer = await file.arrayBuffer();
  const hashBefore = (await sha256Hex(originalBuffer)).slice(0, 32);

  const image = await loadImage(workFile);
  const { naturalHeight: height, naturalWidth: width } = image;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas is unavailable in this browser.");
  }

  context.drawImage(image, 0, 0);
  let outputFormat: "jpeg" | "png" | "webp" =
    scanBefore.format === "png" ? "png" : scanBefore.format === "webp" ? "webp" : "jpeg";
  if (scanBefore.format === "avif") {
    const pixels = context.getImageData(0, 0, width, height).data;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 255) { outputFormat = "png"; break; }
    }
  }
  const cleanBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("Canvas export failed.")),
      `image/${outputFormat}`,
      outputFormat === "png" ? undefined : 0.92,
    );
  });
  // Browsers may fall back to PNG when an encoder is unavailable.
  if (cleanBlob.type === "image/png") outputFormat = "png";
  else if (cleanBlob.type === "image/jpeg") outputFormat = "jpeg";
  else if (cleanBlob.type === "image/webp") outputFormat = "webp";
  else throw new Error("Unsupported output format returned by the browser.");
  const quality = outputFormat === "png" ? null : 92;

  const cleanBuffer = await cleanBlob.arrayBuffer();
  const hashAfter = (await sha256Hex(cleanBuffer)).slice(0, 32);
  const scanAfter = await scanMetadata(cleanBlob);
  if (scanAfter.status !== "complete") throw new Error("Output scan incomplete; clean output could not be verified.");
  const residual = residualFindings(scanAfter);
  if (residual.length) {
    throw new Error(`Output still contains: ${residual.map((finding) => finding.label).join(", ")}`);
  }

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to prepare cleaned image."));
    reader.readAsDataURL(cleanBlob);
  });

  const sizeBefore = file.size;
  const sizeAfter = cleanBlob.size;
  const sizeReductionPct = Math.round(((sizeBefore - sizeAfter) / sizeBefore) * 100);
  const cleanedName = `${file.name.replace(/\.[^.]+$/, "") || "image"}-clean.${outputFormat === "jpeg" ? "jpg" : outputFormat}`;

  return {
    originalName: file.name,
    cleanedName,
    blob: cleanBlob,
    downloadUrl,
    sizeBefore,
    sizeAfter,
    sizeReductionPct,
    quality,
    outputFormat,
    inputScanStatus: scanBefore.status,
    hashBefore,
    hashAfter,
    metadataRemoved,
    width,
    height,
  };
}
