import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronRight, Download, FileImage, LoaderCircle, LockKeyhole, Upload } from "lucide-react";
import { Link } from "wouter";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { MAX_FILES, PhotoSummaries, PlatformPicker } from "@/components/remover/LabelReport";
import SkippedFiles, { type SkippedFile } from "@/components/remover/SkippedFiles";
import { AiLabelFindings, type AiLabelPlatform } from "@/components/remover/AiLabelFindings";
import { usePageMeta } from "@/hooks/usePageMeta";
import { trackEvent } from "@/lib/analytics";
import { fetchPublicFile, selectionSource } from "@/lib/imagePreview";
import { describeImageError, formatBytes, processImage, type ProcessedImageResult } from "@/lib/imageProcessor";
import { scanMetadata, type MetadataScan } from "@/lib/metadataScan";
import { breadcrumbJsonLd, webAppJsonLd } from "@/lib/site";

const path = "/ai-info-remover";
const title = "AI Info Remover for Photos";
const description = "Check up to 20 photos for AI tags, edits and Content Credentials. See platform guidance and compare a clean copy. All scans run locally.";
type Photo = { file: File; scan: MetadataScan };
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
  const [platform, setPlatform] = useState<AiLabelPlatform>(() => window.location.hash === "#tiktok" ? "tiktok" : "instagram");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [selected, setSelected] = useState(0);
  const [skipped, setSkipped] = useState<SkippedFile[]>([]);
  const original = photos[selected];
  const source = selectionSource(photos.map(photo => photo.file));
  const [result, setResult] = useState<ProcessedImageResult | null>(null);
  const [busy, setBusy] = useState<"scan" | "clean" | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => { job.current += 1; }, []);
  useEffect(() => {
    if (original) fileHeading.current?.focus({ preventScroll: true });
  }, [original]);

  async function inspect(input: File[] | Promise<File>) {
    const id = ++job.current;
    setPhotos([]);
    setSkipped([]);
    setSelected(0);
    setResult(null);
    setError("");
    setBusy("scan");
    try {
      const files = Array.isArray(input) ? input : [await input];
      const checked: Photo[] = [];
      const omitted: SkippedFile[] = [];
      for (const file of files) {
        if (id !== job.current) return;
        if (checked.length >= MAX_FILES) {
          omitted.push({ name: file.name, reason: `Check up to ${MAX_FILES} photos at a time.` });
          continue;
        }
        const scan = await scanMetadata(file).catch(() => null);
        if (!scan || scan.status === "unsupported") {
          omitted.push({ name: file.name, reason: scan ? "Choose a JPG, PNG, WebP, HEIC or AVIF image." : "Could not read this file." });
        } else {
          checked.push({ file, scan });
        }
      }
      if (id !== job.current) return;
      setSkipped(omitted);
      setPhotos(checked);
      if (checked.length) trackEvent("ai_label_scan_completed", {
        page: "ai-info-remover", input_source: selectionSource(files), image_count: checked.length,
      });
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
      trackEvent("ai_label_copy_checked", { page: "ai-info-remover", input_source: source, platform });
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
            <PlatformPicker platform={platform} onChange={setPlatform} />
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole aria-hidden className="size-3.5" /> Photos stay on your device</span>
          </div>
          <input
            ref={input}
            id="label-photo"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif"
            className="hidden"
            aria-label="Photo to check"
            onChange={e => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) void inspect(files);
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
                  const files = Array.from(e.dataTransfer.files);
                  if (files.length) void inspect(files);
                }}
                className={`group flex min-h-44 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center transition-colors sm:min-h-56 ${dragging ? "border-cyan bg-cyan/10" : "border-cyan/45 bg-cyan/5 hover:bg-cyan/10"}`}
              >
                {busy === "scan" ? <LoaderCircle aria-hidden className="size-7 animate-spin text-cyan" /> : <Upload aria-hidden className="size-7 text-cyan" />}
                <span className="font-display text-xl font-semibold">{busy === "scan" ? "Checking photos…" : "Choose photos"}</span>
                <span className="text-sm text-muted-foreground">Or drop up to {MAX_FILES} images · JPG, PNG, WebP, HEIC or AVIF</span>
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

          <SkippedFiles title="Photos skipped" files={skipped} />
          {error && <p role="alert" className="my-4 rounded-lg border border-amber-400/35 px-4 py-3 text-sm text-amber-200">{error}</p>}
          {original && (
            <div className="space-y-5">
              <PhotoSummaries photos={photos} selected={selected} page="ai-info-remover" onSelect={index => {
                if (selected === index) return;
                job.current++;
                setBusy(null);
                setResult(null);
                setError("");
                setSelected(index);
                trackEvent("ai_label_explanation_opened", { page: "ai-info-remover", input_source: source, platform });
              }} />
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
              <AiLabelFindings page="ai-info-remover" inputSource={source} platform={platform} original={original.scan} cleaned={result ? { status: result.outputScanStatus, hints: result.outputHints } : undefined} />
              <div className="flex flex-wrap items-center gap-4 border-t border-border pt-5">
                {result ? (
                  <>
                    <a href={result.downloadUrl} download={result.cleanedName} onClick={() => trackEvent("ai_label_download", { page: "ai-info-remover", input_source: source })} className={primaryButton}><Download aria-hidden className="size-4" /> Download clean copy</a>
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
                      : "Strips embedded metadata, including location and camera details. The picture is copied without re-encoding when the file structure allows it."}</p>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="mt-10 space-y-4 border-t border-border pt-6 text-sm leading-6 text-muted-foreground">
          <h2 className="font-display text-xl font-semibold text-foreground">How to read an AI label check</h2>
          <p>
            Try the crane above. Its <Link href="/remove-metadata-from-chatgpt-images" className="text-cyan underline">OpenAI image</Link> contains
            a C2PA manifest and a creation action marked <code className="break-all">trainedAlgorithmicMedia</code>.
            The cleaned PNG re-scan finds neither in the file. Neither scan tests the pixels for SynthID.
            To check both signals, use the{" "}
            <Link href="/openai-image-checker" className="text-cyan underline">OpenAI Image Checker</Link> with the original file.
            That separate check requires uploading it to OpenAI.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>A file can declare an AI edit, such as <Link className="text-cyan underline" href="/remove-metadata-from-apple-image-playground-images">Apple Photos Clean Up</Link>, even when the original was a camera photo.</li>
            <li>A tool name alone tells you which software appears in the file. Cameras can also add <Link href="/remove-ai-content-credentials" className="text-cyan underline">Content Credentials</Link>. This local scan does not verify signatures.</li>
            <li>An incomplete scan leaves unread fields. Even a complete scan with no AI declaration cannot rule out AI use.</li>
          </ul>
          <h2 className="font-display text-xl font-semibold text-foreground">Already labeled?</h2>
          <p>
            Check the <Link href="/instagram-ai-info-label" className="text-cyan underline">Instagram notice</Link> for a separate recommendation restriction.
            For a <Link href="/tiktok-ai-generated-label" className="text-cyan underline">TikTok carousel</Link>, review each slide and any effects used.
            Save the original, edit history and a screenshot before requesting a review in the app.
          </p>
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
