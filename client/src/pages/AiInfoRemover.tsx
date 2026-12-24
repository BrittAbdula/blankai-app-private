import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronRight, Download, FileImage, Globe2, LoaderCircle, LockKeyhole, Upload } from "lucide-react";
import { Link } from "wouter";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { AI_LABEL_PLATFORMS, AiLabelFindings, type AiLabelPlatform } from "@/components/remover/AiLabelFindings";
import { usePageMeta } from "@/hooks/usePageMeta";
import { trackEvent } from "@/lib/analytics";
import { fetchPublicFile } from "@/lib/imagePreview";
import { describeImageError, formatBytes, processImage, type ProcessedImageResult } from "@/lib/imageProcessor";
import { scanMetadata, type MetadataScan } from "@/lib/metadataScan";
import { breadcrumbJsonLd, webAppJsonLd } from "@/lib/site";

const path = "/ai-info-remover";
const title = "AI Info Remover for Photos";
const description = "Check a photo for embedded AI labels and Content Credentials. See what they mean for your platform, then clean a local copy and compare the results.";
const samplePath = "/examples/ai-label-crane.png";
const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg gradient-cyan px-5 py-2.5 text-sm font-semibold text-navy transition-opacity hover:opacity-90 disabled:opacity-60";

export default function AiInfoRemover() {
  usePageMeta({
    title: title + " – Check and Clean AI Tags | BlankAI",
    description,
    canonical: path,
    jsonLd: [
      webAppJsonLd({ name: title, path, description }),
      breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: title, path }]),
    ],
  });

  const input = useRef<HTMLInputElement>(null);
  const fileHeading = useRef<HTMLHeadingElement>(null);
  const job = useRef(0);
  const [platform, setPlatform] = useState<AiLabelPlatform>("instagram");
  const [original, setOriginal] = useState<{ file: File; scan: MetadataScan } | null>(null);
  const [result, setResult] = useState<ProcessedImageResult | null>(null);
  const [busy, setBusy] = useState<"scan" | "clean" | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => { job.current += 1; }, []);
  useEffect(() => {
    if (original) fileHeading.current?.focus({ preventScroll: true });
  }, [original]);

  async function inspect(source: File | Promise<File>) {
    const id = ++job.current;
    setOriginal(null);
    setResult(null);
    setError("");
    setBusy("scan");
    try {
      const file = await source;
      const scan = await scanMetadata(file);
      if (job.current !== id) return;
      if (scan.status === "unsupported") {
        setError("Choose a JPG, PNG, WebP, HEIC or AVIF image. This file format could not be read.");
        return;
      }
      setOriginal({ file, scan });
      trackEvent("ai_label_scan_completed", { page: "ai-info-remover" });
    } catch {
      if (job.current === id) setError("The photo could not be opened. Choose another image or try again.");
    } finally {
      if (job.current === id) setBusy(null);
    }
  }

  async function clean() {
    if (!original || busy) return;
    const id = ++job.current;
    setError("");
    setBusy("clean");
    try {
      const copy = await processImage(original.file);
      if (id !== job.current) return;
      setResult(copy);
      trackEvent("ai_label_copy_checked", { page: "ai-info-remover" });
    } catch (problem) {
      if (job.current === id) setError(describeImageError(problem));
    } finally {
      if (job.current === id) setBusy(null);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader toolAnchor="#tool" />
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-24 sm:px-8 md:pt-28">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-cyan">Home</Link>
          <ChevronRight aria-hidden className="size-3" />
          <span aria-current="page">AI Info Remover</span>
        </nav>
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          See which AI tags travel with your image, what they mean for your platform, and what changes when you save a clean copy.
        </p>

        <section id="tool" aria-label="Photo label checker" className="mt-8 scroll-mt-24 border-t border-border pt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Globe2 aria-hidden className="size-4 text-cyan" /> Publishing platform
              <select value={platform} onChange={e => setPlatform(e.target.value as AiLabelPlatform)} className="min-h-10 max-w-full rounded-md border border-border bg-card px-2.5 text-sm text-foreground">
                {Object.entries(AI_LABEL_PLATFORMS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole aria-hidden className="size-3.5" /> Photos stay on your device</span>
          </div>
          <input
            ref={input}
            id="label-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif"
            className="hidden"
            aria-label="Photo to check"
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void inspect(file);
            }}
          />

          {!original && (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <button
                type="button" disabled={busy === "scan"} onClick={() => input.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => {
                  e.preventDefault();
                  setDragging(false);
                  const files = e.dataTransfer.files;
                  if (files.length > 1) setError("Choose one photo at a time to see its individual report.");
                  else if (files[0]) void inspect(files[0]);
                }}
                className={`group flex min-h-44 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center transition-colors sm:min-h-56 ${dragging ? "border-cyan bg-cyan/10" : "border-cyan/45 bg-cyan/5 hover:bg-cyan/10"}`}
              >
                {busy === "scan" ? <LoaderCircle aria-hidden className="size-7 animate-spin text-cyan" /> : <Upload aria-hidden className="size-7 text-cyan" />}
                <span className="font-display text-xl font-semibold">{busy === "scan" ? "Checking photo…" : "Choose a photo"}</span>
                <span className="text-sm text-muted-foreground">Or drop a JPG, PNG, WebP, HEIC or AVIF here</span>
              </button>
              <button type="button" disabled={busy === "scan"} onClick={() => void inspect(fetchPublicFile(samplePath))} className="group relative isolate flex min-h-36 items-end overflow-hidden rounded-xl border border-border text-left sm:min-h-56">
                <img src="/examples/ai-label-crane-preview.webp" alt="" width="600" height="400" className="absolute inset-0 -z-20 size-full object-cover" />
                <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/35 to-transparent" />
                <span className="p-4 sm:p-5">
                  <span className="flex items-center gap-2 font-display text-lg font-semibold text-white">Try sample photo <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-1" /></span>
                  <span className="mt-1 block text-xs text-white/85">AI-generated crane with OpenAI Content Credentials</span>
                </span>
              </button>
            </div>
          )}

          {error && <p role="alert" className="my-4 rounded-lg border border-amber-400/35 px-4 py-3 text-sm text-amber-200">{error}</p>}
          {original && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileImage aria-hidden className="size-6 shrink-0 text-cyan" />
                  <div className="min-w-0">
                    <h2 ref={fileHeading} tabIndex={-1} className="break-all font-display text-lg font-semibold outline-none">{original.file.name}</h2>
                    <p className="font-mono-custom text-xs text-muted-foreground">{original.scan.format.toUpperCase()} · {formatBytes(original.file.size)}</p>
                  </div>
                </div>
                <button type="button" onClick={() => input.current?.click()} className="min-h-10 text-sm font-medium text-cyan hover:underline">Choose another photo</button>
              </div>
              <AiLabelFindings platform={platform} original={original.scan} cleaned={result ? { status: result.outputScanStatus, hints: result.outputHints } : undefined} />
              <div className="flex flex-wrap items-center gap-4 border-t border-border pt-5">
                {result ? (
                  <>
                    <a href={result.downloadUrl} download={result.cleanedName} onClick={() => trackEvent("ai_label_download", { page: "ai-info-remover" })} className={primaryButton}><Download aria-hidden className="size-4" /> Download clean copy</a>
                    <p role="status" className="min-w-0 text-sm text-muted-foreground">
                      {result.outputVerified ? "Copy re-scanned." : "Review the output before sharing. The scan could not confirm a clean copy."}
                      {" "}{result.outputFormat.toUpperCase()} · {formatBytes(result.sizeAfter)} · {result.lossless ? "original picture kept" : "picture re-encoded"}
                      {result.notes.map(note => <span key={note} className="block text-amber-200">{note}</span>)}
                    </p>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={busy === "clean"} onClick={() => void clean()} className={primaryButton}>
                      {busy === "clean" ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <FileImage aria-hidden className="size-4" />}
                      {busy === "clean" ? "Cleaning and re-checking…" : "Create clean copy"}
                    </button>
                    <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{original.scan.format === "heif" || original.scan.format === "avif"
                      ? "Strips embedded metadata, including location and camera details. This format has to be converted, so the picture is compressed again."
                      : "Strips embedded metadata, including location and camera details. The picture itself is copied exactly."}</p>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="mt-10 border-t border-border pt-6">
          <h2 className="font-display text-xl font-semibold">Can I remove an AI label from a published photo?</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            This tool cleans the file you choose. Labels on existing posts are managed by the platform. A new upload may still be labeled from pixel watermarks, image analysis or your own disclosure.
          </p>
          <Link href="/platform-ai-labels" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-cyan hover:underline">See how platforms label AI images <ArrowRight aria-hidden className="size-3.5" /></Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
