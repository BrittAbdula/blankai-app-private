import { trackEvent } from "./analytics";
import type { BatchOutcome, OutputFormat } from "./imageProcessor";
import { selectionSource } from "./imagePreview";
import type { ScannedFormat } from "./metadataScan";

export function batchContext(page: string, files: File[], format: OutputFormat) {
  const n = files.length;
  return {
    page,
    pipeline_version: "2",
    input_source: selectionSource(files),
    batch_size: n === 1 ? "1" : n <= 5 ? "2-5" : n <= 10 ? "6-10" : n <= 20 ? "11-20" : "over_limit",
    output_format: format,
  };
}

type Failure = Extract<BatchOutcome, { error: string }>["diagnostic"];

// Explicit allowlist. Never pass file objects, names, metadata or exception strings.
export function trackFileProblem(
  context: ReturnType<typeof batchContext>,
  file: File,
  diagnostic: Failure | { stage: "preview" | "read"; source: ScannedFormat; mode: "unknown" },
  outcome: "skipped" | "preview_only" | "partial" | "failed" | "unverified",
) {
  const mb = file.size / 1048576;
  const pixels = "pixels" in diagnostic ? diagnostic.pixels : undefined;
  trackEvent("remover_file_failed", {
    ...context,
    outcome,
    failure_stage: diagnostic.stage,
    input_format: diagnostic.source,
    processing_mode: diagnostic.mode,
    size_bucket: mb < 1 ? "lt1MB" : mb < 5 ? "1-5MB" : mb < 20 ? "5-20MB" : "20MB+",
    pixel_bucket: !pixels ? "unknown" : pixels < 4e6 ? "lt4MP" : pixels < 16e6 ? "4-16MP" : "16MP+",
  });
}
