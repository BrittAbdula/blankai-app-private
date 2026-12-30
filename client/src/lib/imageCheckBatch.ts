import { imageType, maxImageBytes } from "../../../shared/openaiImage";
import type { ImageReport } from "../../../functions/api/openai-image-check";
import { scanMetadata } from "./metadataScan";

export const maxChecks = 20;
const maxZipBytes = 100 * 1024 * 1024;
const maxEntries = 200;

export type CheckItem = {
  id: string;
  file: File;
  note: string;
  status: "ready" | "queued" | "checking" | "failed" | "complete";
  retried?: boolean;
  error?: string;
  report?: ImageReport;
  checkedAt?: string;
};

export function isZip(file: File) {
  return /\.zip$/i.test(file.name) || ["application/zip", "application/x-zip-compressed"].includes(file.type);
}

export async function readSelection(files: File[], existing: CheckItem[]) {
  const ids = new Set(existing.map(item => item.id));
  const added: CheckItem[] = [];
  const skipped = new Map<string, number>();
  const skip = (reason: string) => skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
  const full = () => ids.size >= maxChecks;
  const overflow = "Queue full (20 images). Clear or remove items to add more.";
  const oversized = "Image exceeds 10 MB.";
  const unsupported = "Only JPG, PNG, WebP and GIF images are supported.";
  let extracted = 0;
  let entries = 0;

  async function add(file: File) {
    if (file.size > maxImageBytes) return skip(oversized);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    if (!type) return skip(unsupported);
    // Identical bytes only. Neither the digest nor the file name leaves this page.
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const id = Array.from(new Uint8Array(hash)).join(".");
    if (ids.has(id)) return skip("Duplicate image.");
    const image = new File([file], file.name, { type });
    const scan = type === "image/gif" ? null : await scanMetadata(image, bytes).catch(() => null);
    const note = scan?.hints.c2pa ? "C2PA manifest found. Signature not yet verified."
      : scan?.status === "complete" ? "No embedded C2PA manifest found. A watermark may still be present."
      : "Local C2PA scan unavailable for this file.";
    ids.add(id);
    added.push({ id, file: image, note, status: "ready" });
  }

  async function unpack(file: File) {
    if (file.size > maxZipBytes) return skip("ZIP exceeds 100 MB.");
    const { BlobReader, ZipReader } = await import("@zip.js/zip.js");
    const reader = new ZipReader(new BlobReader(file), {
      useWebWorkers: false, checkCrc32: true, checkOverlappingEntry: true,
    });
    try {
      for await (const entry of reader.getEntriesGenerator()) {
        if (++entries > maxEntries) return skip("ZIP entry limit reached (200).");
        if (entry.directory || /(^|\/)(__MACOSX|\.)/.test(entry.filename)) continue;
        if (full()) return skip(overflow);
        if (entry.encrypted) { skip("Encrypted ZIP entry."); continue; }
        if (!/\.(png|jpe?g|gif|webp)$/i.test(entry.filename)) { skip(unsupported); continue; }
        if (entry.uncompressedSize > maxImageBytes) { skip(oversized); continue; }
        if (entry.uncompressedSize > 200 * entry.compressedSize) { skip("Excessive ZIP compression."); continue; }
        if (entry.uncompressedSize + extracted > maxZipBytes) return skip("ZIP expanded size exceeds 100 MB.");
        try {
          // Bound actual output as well as the sizes declared by the archive.
          const chunks: Uint8Array[] = [];
          let size = 0;
          await entry.getData(new WritableStream<Uint8Array>({
            write(chunk) {
              size += chunk.length;
              extracted += chunk.length;
              if (size > entry.uncompressedSize || extracted > maxZipBytes) throw new Error("ZIP size exceeded");
              chunks.push(chunk);
            },
          }));
          await add(new File(chunks, entry.filename));
        } catch {
          skip("Damaged or unsupported ZIP entry.");
        }
      }
    } finally {
      await reader.close();
    }
  }

  for (const file of files) {
    if (full()) { skip(overflow); break; }
    const zip = isZip(file);
    try {
      if (zip) await unpack(file);
      else await add(file);
    } catch {
      skip(zip ? "Could not read ZIP. Use an unencrypted ZIP file." : "Could not open image.");
    }
  }
  if (!added.length && !skipped.size) skip("No supported images found.");
  return { added, skipped };
}

export function detected(report: ImageReport) {
  return report.c2pa.outcome === "detected" || report.synthid.outcome === "detected";
}

function csvCell(value?: string | null) {
  const text = (value ?? "").replace(/[\u0000-\u001f]/g, " ").replaceAll('"', '""');
  return '"' + (/^\s*[=+@＝＋－＠-]/.test(text) ? "'" : "") + text + '"';
}

export function checkCsv(items: CheckItem[], names: boolean) {
  const header = ["Image", ...(names ? ["Filename"] : []), "Status", "Checked UTC", "OpenAI C2PA",
    "Credential state", "Verified issuer", "C2PA model", "C2PA generated", "OpenAI SynthID",
    "SynthID model", "SynthID generated", "Error"];
  const rows = items.map(({ file, status, checkedAt, report, error }, index) => {
    const { c2pa, synthid } = report ?? {};
    return [String(index + 1), ...(names ? [file.name] : []), status, checkedAt, c2pa?.outcome,
      c2pa?.validation_state, c2pa && ["trusted", "valid"].includes(c2pa.validation_state) ? c2pa.issuer : "",
      c2pa?.outcome === "detected" ? c2pa.model : "", c2pa?.outcome === "detected" ? c2pa.generated_at : "",
      synthid?.outcome, synthid?.outcome === "detected" ? synthid.model : "",
      synthid?.outcome === "detected" ? synthid.generated_at : "", error];
  });
  return "\uFEFF" + [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
