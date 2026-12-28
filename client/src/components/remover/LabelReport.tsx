import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { selectionSource } from "@/lib/imagePreview";
import type { MetadataScan } from "@/lib/metadataScan";
import { AI_LABEL_PLATFORMS, AiLabelFindings, type AiLabelPlatform, sourceTypeMeanings } from "./AiLabelFindings";

export const MAX_FILES = 20;
export type LabelPhoto = { file: File; scan: MetadataScan | null };

export function labelSummary(scan: MetadataScan | null) {
  if (!scan || scan.status === "unsupported") return "Could not read metadata";
  const { hints } = scan;
  const parts = [];
  if (hints.aiSourceType) parts.push(`File declaration · ${sourceTypeMeanings[hints.aiSourceType] ?? hints.aiSourceType}`);
  else if (hints.digitalCapture) parts.push("Camera capture declared");
  if (hints.cnAigcLabel) parts.push("AIGC marker found");
  if (hints.c2pa) parts.push("C2PA signature unverified");
  if (!parts.length && hints.aiTools.length) parts.push("Tool or workflow only");
  if (scan.status === "partial") parts.push("Incomplete scan");
  return parts.join(" · ") || "No AI declaration found";
}

export function PlatformPicker({ platform, onChange }: {
  platform: AiLabelPlatform;
  onChange: (value: AiLabelPlatform) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      <Globe2 aria-hidden className="size-4 text-cyan" /> Publishing platform
      <select value={platform} onChange={e => onChange(e.target.value as AiLabelPlatform)} className="min-h-10 max-w-full rounded-md border border-border bg-card px-2.5 text-sm text-foreground">
        {Object.entries(AI_LABEL_PLATFORMS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

export function PhotoSummaries({ photos, selected, onSelect, page }: {
  photos: LabelPhoto[];
  selected: number;
  onSelect: (index: number) => void;
  page: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const source = selectionSource(photos.map(p => p.file));
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      trackEvent("ai_label_entry_viewed", { page, input_source: source, image_count: photos.length });
      observer.disconnect();
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [page, photos.length, source]);

  return (
    <div ref={ref} aria-label="AI label summary" className="text-sm">
      {photos.length === 1 ? (
        <p className="font-medium">{labelSummary(photos[0].scan)}</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">Select one of {photos.length} photos to inspect its label signals.</p>
          <ol className="max-h-36 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background/40 sm:max-h-48">
            {photos.map(({ file, scan }, i) => (
              <li key={i}>
                <button type="button" aria-pressed={i === selected} onClick={() => onSelect(i)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-muted/60 aria-pressed:bg-cyan/10">
                  <span className="font-mono-custom text-cyan">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-muted-foreground">{file.name}</span>
                    <span className="block font-medium">{labelSummary(scan)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export function StagedLabelReport({ files, scans, page }: {
  files: File[];
  scans: (MetadataScan | null)[];
  page: string;
}) {
  const defaultPlatform = (Object.keys(AI_LABEL_PLATFORMS) as AiLabelPlatform[]).find(key => page.startsWith(key + "-"));
  const [platform, setPlatform] = useState<AiLabelPlatform>(defaultPlatform ?? "instagram");
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const source = selectionSource(files);
  function expand(index: number) {
    if (!open) trackEvent("ai_label_explanation_opened", { page, input_source: source, platform });
    setSelected(index);
    setOpen(true);
  }
  return (
    <section className="rounded-xl border border-cyan/20 bg-cyan/5 px-3 py-2.5">
      <PhotoSummaries photos={files.map((file, i) => ({ file, scan: scans[i] }))} page={page}
        selected={selected} onSelect={expand} />
      <button type="button" aria-expanded={open} onClick={() => open ? setOpen(false) : expand(selected)}
        className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-left text-sm font-medium text-cyan hover:underline">
        Why might this be labeled AI?
        <ChevronDown aria-hidden className={`size-4 shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <PlatformPicker platform={platform} onChange={setPlatform} />
          {files.length > 1 && <p className="break-all text-xs text-muted-foreground">{selected + 1} · {files[selected].name}</p>}
          <AiLabelFindings platform={platform} original={scans[selected]} page={page} inputSource={source} />
        </div>
      )}
    </section>
  );
}
