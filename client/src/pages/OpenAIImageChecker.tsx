import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronRight, CloudUpload, Download, ImagePlus, LoaderCircle, LockKeyhole, RotateCcw, X } from "lucide-react";
import { Link } from "wouter";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { usePageMeta } from "@/hooks/usePageMeta";
import { fetchPublicFile } from "@/lib/imagePreview";
import { formatBytes } from "@/lib/imageProcessor";
import { trackEvent } from "@/lib/analytics";
import { batchSize, useImageChecks } from "@/hooks/useImageChecks";
import { checkCsv, detected, isZip, maxChecks, readSelection, type CheckItem } from "@/lib/imageCheckBatch";
import { breadcrumbJsonLd, webAppJsonLd } from "@/lib/site";
import type { ImageReport } from "../../../functions/api/openai-image-check";

const path = "/openai-image-checker";
const title = "OpenAI Image Checker";
const description = "Check up to 20 images for OpenAI C2PA credentials and SynthID watermarks. Preview photos or a ZIP locally, confirm uploads and export a batch CSV report.";

function Report({ report }: { report: ImageReport }) {
  const { c2pa, synthid } = report;
  const matched = detected(report);
  const validation = { trusted: "Trusted signature", valid: "Valid signature", invalid: "Invalid credentials", not_present: "No manifest found" };
  return (
    <div role="status" className="space-y-3">
      <h2 className="font-display text-2xl font-bold">{matched ? "OpenAI signal detected" : "No OpenAI signals detected"}</h2>
      <p className="text-sm leading-6 text-muted-foreground">
        {matched ? "OpenAI tools likely generated or edited this image. The signals can’t tell how much changed."
          : "The file may still contain AI-generated content. Other providers and older images can go unrecognized."}
      </p>
      {[c2pa, synthid].map(signal => (
        <div key={signal.type} className="border-t border-border pt-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>{signal.type === "c2pa" ? "OpenAI C2PA credentials" : "OpenAI SynthID watermark"}</span>
            <span className={signal.outcome === "detected" ? "text-cyan" : "text-muted-foreground"}>
              {signal.outcome === "detected" ? "Detected" : "Not detected"}
            </span>
          </div>
          <div className="mt-1 space-y-1 break-words text-muted-foreground">
            {signal.type === "c2pa" && (
              <p className={signal.validation_state === "invalid" ? "text-amber-300" : ""}>
                {validation[signal.validation_state]}{signal.issuer && ["trusted", "valid"].includes(signal.validation_state) && " · " + signal.issuer}
              </p>
            )}
            {signal.outcome === "detected" && signal.model && <p>Model · {signal.model}</p>}
            {signal.outcome === "detected" && signal.generated_at && <p>Generated · {new Date(signal.generated_at).toUTCString()}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Preview({ file, single }: { file: File; single: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return url ? <img src={url} alt="Selected image preview" decoding="async" loading="lazy"
    className={single ? "mx-auto max-h-52 rounded-lg object-contain" : "size-14 shrink-0 rounded-lg bg-background object-contain sm:size-16"} /> : null;
}

const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:border-cyan/60 hover:text-cyan disabled:opacity-50";
const filters = ["All", "Detected", "Not detected", "Invalid credentials", "Unfinished"] as const;

function matches(item: CheckItem, filter: typeof filters[number]) {
  if (filter === "All") return true;
  if (filter === "Unfinished") return !item.report;
  if (!item.report) return false;
  if (filter === "Invalid credentials") return item.report.c2pa.validation_state === "invalid";
  return detected(item.report) === (filter === "Detected");
}

function ImageQueue() {
  const input = useRef<HTMLInputElement>(null);
  const { items, setItems, enqueue, checking, pending, wait, limited, paused, setPaused, cancelPending } = useImageChecks();
  const [reading, setReading] = useState(false);
  const [warning, setWarning] = useState("");
  const [names, setNames] = useState(false);
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [dragging, setDragging] = useState(false);
  const ready = items.filter(row => row.status === "ready").length;
  const failed = items.filter(row => row.status === "failed").length;
  const complete = items.filter(row => row.status === "complete").length;
  const count = items.length;
  const single = count === 1;
  const full = count >= maxChecks;
  const busy = !!(checking || pending);

  async function select(source: File[] | Promise<File>) {
    if (reading || full) return;
    setReading(true);
    setWarning("");
    setFilter("All");
    try {
      const files = Array.isArray(source) ? source : [await source];
      const zip = files.some(isZip);
      const input_source = !Array.isArray(source) ? "sample" : zip ? "zip" : "files";
      trackEvent("image_check_selected", { input_source, batch_size: batchSize(files.length), appended: count > 0 });
      if (zip) trackEvent("image_check_zip_selected");
      const { added, skipped } = await readSelection(files, items);
      setItems(list => [...list, ...added]);
      setWarning(Array.from(skipped, ([reason, n]) => n > 1 ? reason + " (×" + n + ")" : reason).join(" "));
      const size = count + added.length;
      trackEvent("image_check_preflight", {
        input_source, batch_size: batchSize(size), added_count: added.length, skipped: skipped.size > 0,
      });
      if (count < 2 && size >= 2) trackEvent("image_check_batch_ready", { input_source });
      if (count && added.length) trackEvent("image_check_appended", { input_source, processing: busy });
      if (!added.length) trackEvent("image_check_import_failed", { input_source });
    } catch {
      setWarning("Could not open selection. Please try again.");
      trackEvent("image_check_import_failed");
    } finally {
      setReading(false);
    }
  }

  function download() {
    const csv = new Blob([checkCsv(items, names)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(csv);
    link.download = "blankai-image-report.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    trackEvent("image_check_export", { batch_size: batchSize(count), completed_count: complete, failed_count: failed });
    if (!single) trackEvent("image_check_batch_export", { batch_size: batchSize(count), all_complete: complete === count });
  }

  function clear() {
    setItems([]);
    setNames(false);
    setWarning("");
    setFilter("All");
  }

  return (
    <section aria-label="Image verification" className="mt-7"
      onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        if (full) setWarning("Queue full. Remove an image or clear the list first.");
        else if (reading) setWarning("Still reading files. Drop the next selection when ready.");
        else if (event.dataTransfer.files.length) void select(Array.from(event.dataTransfer.files));
      }}>
      <input className="hidden" type="file" multiple aria-label="Images or ZIP to check" ref={input}
        accept="image/png,image/jpeg,image/webp,image/gif,.zip,application/zip"
        onChange={e => {
          if (e.target.files?.length) void select(Array.from(e.target.files));
          e.target.value = "";
        }} />
      {warning && <p role="alert" className="mb-3 text-sm text-amber-200">{warning}</p>}
      {!count ? (
        <div className="grid gap-4 sm:grid-cols-[1.45fr_1fr]">
          <button disabled={reading} onClick={() => input.current?.click()}
            className={`flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-cyan/50 p-5 transition-colors hover:bg-cyan/10 sm:min-h-64 ${dragging ? "bg-cyan/15" : "bg-cyan/5"}`}>
            {reading ? <LoaderCircle aria-hidden className="size-8 animate-spin text-cyan" /> : <ImagePlus aria-hidden className="size-8 text-cyan" />}
            <span className="font-display text-xl font-semibold">{reading ? "Reading files…" : "Choose images or a ZIP"}</span>
            <span className="text-sm leading-6 text-muted-foreground">Drop up to 20 images here<br/>JPG, PNG, WebP or GIF · 10 MB each · ZIP up to 100 MB</span>
          </button>
          <button disabled={reading} onClick={() => void select(fetchPublicFile("/examples/ai-label-crane.png"))}
            className="group relative isolate flex min-h-36 items-end overflow-hidden rounded-xl text-left">
            <img src="/examples/ai-label-crane-preview.webp" alt="" width="600" height="400" className="absolute inset-0 -z-20 size-full object-cover transition-transform motion-safe:group-hover:scale-105" />
            <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
            <span className="flex items-center gap-2 p-5 font-display text-lg font-semibold text-white">Try the sample image <ArrowRight aria-hidden className="size-4" /></span>
          </button>
        </div>
      ) : (
        <div className={`min-w-0 rounded-xl border bg-card p-4 sm:p-6 ${dragging ? "border-cyan" : "border-border"}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 aria-live="polite" className="font-display text-lg font-semibold">
              {busy || complete || failed ? `${complete} of ${count} verified` : `${count} of ${maxChecks} images`}
              {failed > 0 && <span className="text-amber-200"> · {failed} failed</span>}
            </h2>
            <div className="flex flex-wrap gap-2">
              <button className={action} disabled={reading || full} onClick={() => input.current?.click()}>
                <ImagePlus aria-hidden className="size-4" />{reading ? "Reading…" : full ? "Queue full" : "Add images or ZIP"}
              </button>
              <button className={action} disabled={busy || reading} onClick={clear}>
                <RotateCcw aria-hidden className="size-4" />{single ? "Choose another image" : "Clear all"}
              </button>
            </div>
          </div>
          {busy && <div className="mt-4 space-y-3">
            <progress className="block h-1.5 w-full accent-cyan" aria-label="Checks finished" max={count} value={complete + failed} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="mr-auto text-muted-foreground">{checking} checking · {pending} {paused ? "paused" : "queued"} · Keep this tab open</span>
              {pending > 0 && <>
                <button className={action} onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause queue"}</button>
                <button className={action} onClick={cancelPending}>Cancel pending</button>
              </>}
            </div>
            {wait > 0 && !paused && <p role={limited ? "alert" : "status"} className="text-sm text-amber-200">
              {limited ? "Too many checks." : "Five checks per minute."} Resuming automatically in {wait}s.
            </p>}
          </div>}
          {!!(ready || failed) && filter !== "All" && filter !== "Unfinished" ?
            <button className={action + " mt-4"} onClick={() => setFilter("All")}>Review unverified images ({ready + failed})</button>
            : !!(ready || failed) && <div className="mt-4 space-y-3">
            <p id="upload-notice" className="text-sm leading-6 text-muted-foreground">
              BlankAI forwards each confirmed original and its metadata to OpenAI without saving it. Newly added images wait for your confirmation.
            </p>
            <div className="flex flex-wrap gap-3">
              {ready > 0 && <button disabled={reading} onClick={() => { setFilter("All"); enqueue("ready"); }} aria-describedby="upload-notice"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg gradient-cyan px-4 py-2.5 text-sm font-semibold text-navy transition-opacity hover:opacity-90 disabled:opacity-60">
                <CloudUpload aria-hidden className="size-4 shrink-0" />
                {single ? "Upload and verify with OpenAI" : `Upload and verify ${ready} new ${ready === 1 ? "image" : "images"}`}
              </button>}
              {failed > 0 && <button className={action} aria-describedby="upload-notice" onClick={() => { setFilter("All"); enqueue("failed"); }}>
                Retry failed ({failed})
              </button>}
            </div>
          </div>}
          {!!(complete || failed) && <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm">
            {!single && <select aria-label="Filter results" className="mr-auto max-w-full rounded-lg border border-border bg-background p-2"
              value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
              {filters.map(label => <option key={label} value={label}>{label} ({items.filter(row => matches(row, label)).length})</option>)}
            </select>}
            <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={names} onChange={e => setNames(e.target.checked)} /> Include filenames</label>
            <button className={action} onClick={download}><Download aria-hidden className="size-4 text-cyan" /> Export CSV ({count})</button>
          </div>}
          <ol className="mt-4 border-t border-border">
            {items.map((row, i) => (single || matches(row, filter)) && (
              <li key={row.id} className={`flex gap-4 border-b border-border py-4 last:border-0 last:pb-0 ${single ? "flex-col sm:flex-row sm:[&>img]:max-w-[36%]" : ""}`}>
                <Preview file={row.file} single={single} />
                <div className="min-w-0 flex-1 space-y-2 text-sm">
                  <div className="flex items-start gap-2">
                    <span className="mr-auto min-w-0 break-all font-medium"><span className="mr-2 text-muted-foreground">#{i+1}</span><bdi>{row.file.name}</bdi> <span className="inline-block whitespace-nowrap text-xs text-muted-foreground">{formatBytes(row.file.size)}</span></span>
                    {!single && row.status !== "checking" && row.status !== "queued" && <button aria-label={`Remove image ${i + 1}`} disabled={reading}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:text-cyan" onClick={() => {
                        setItems(list => list.filter(item => item.id !== row.id));
                        setFilter("All");
                        setWarning("");
                      }}><X aria-hidden className="size-4" /></button>}
                  </div>
                  {row.status === "ready" && <p className="text-muted-foreground"><span className="text-cyan">Ready · </span>{row.note}</p>}
                  {row.status === "queued" && <p className="text-muted-foreground">{paused ? "Paused" : "Queued"}</p>}
                  {row.status === "checking" && <p className="flex items-center gap-2 text-cyan"><LoaderCircle aria-hidden className="size-4 animate-spin" /> Checking with OpenAI…</p>}
                  {row.error && <p role="alert" className="text-amber-200">{row.error} <a className="underline" href="https://openai.com/research/verify/" target="_blank" rel="noopener noreferrer">Try OpenAI Verify</a></p>}
                  {row.report && (single ? <Report report={row.report} /> :
                    <details>
                      <summary className="cursor-pointer leading-6 hover:text-cyan">
                        <span className={detected(row.report) ? "text-cyan" : "text-muted-foreground"}>
                          {detected(row.report) ? "OpenAI signal detected" : "No OpenAI signals detected"}
                        </span>
                        <span className="ml-2 inline-block text-xs text-muted-foreground">C2PA {row.report.c2pa.outcome === "detected" ? "✓" : "–"} · SynthID {row.report.synthid.outcome === "detected" ? "✓" : "–"}</span>
                        {row.report.c2pa.validation_state === "invalid" && <span className="ml-2 text-amber-200">Invalid credentials</span>}
                      </summary>
                      <div className="pt-3"><Report report={row.report} /></div>
                    </details>)}
                </div>
              </li>
            ))}
          </ol>
          {!single && !items.some(row => matches(row, filter)) && <p className="pt-4 text-sm text-muted-foreground">No images match this filter.</p>}
        </div>
      )}
      <p className="mt-4 flex items-start gap-2 text-sm leading-6 text-muted-foreground">
        <LockKeyhole aria-hidden className="mt-1 size-4 shrink-0" />
        <span>Previews, ZIP extraction and CSV exports stay on this device. Only confirmed images go to OpenAI. <Link className="underline hover:text-cyan" href="/privacy">Privacy details</Link></span>
      </p>
    </section>
  );
}

export default function OpenAIImageChecker() {
  usePageMeta({
    title: title + " – Verify ChatGPT Images | BlankAI", description, canonical: path,
    jsonLd: [
      webAppJsonLd({ name: title, path, description }),
      breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: title, path }]),
    ],
  });
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-24 sm:px-8 md:pt-28">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-cyan">Home</Link><ChevronRight aria-hidden className="size-3" />
          <span aria-current="page">{title}</span>
        </nav>
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">OpenAI Image <span className="text-cyan">Checker</span></h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          Check up to 20 images for signs of ChatGPT or OpenAI editing. Preview your files locally, verify them with OpenAI and export one CSV report.
        </p>
        <ImageQueue />
        <section className="mt-10 max-w-3xl space-y-4 text-base leading-7 text-muted-foreground [&_a]:text-cyan [&_a]:underline">
          <h2 className="font-display text-2xl font-bold text-foreground">How to check a ChatGPT image</h2>
          <p>Choose the original download when you can. A screenshot, crop or converted copy can lose details that help identify its source. For a private check of file metadata alone, use the <Link href="/ai-info-remover">local AI label checker</Link>.</p>
          <p>BlankAI uses the <a href="https://developers.openai.com/api/docs/guides/content-provenance">OpenAI Content Provenance API</a> for two separate checks. A signed C2PA record can name the tool that generated the image. SynthID is a watermark embedded in the pixels.</p>
          <h2 className="pt-3 font-display text-2xl font-bold text-foreground">How do batch checks work?</h2>
          <p>Select multiple images or drop an unencrypted ZIP. Each image can be up to 10 MB. ZIP files can contain up to 200 entries and 100 MB of image data after extraction. Duplicate files and nested archives are skipped.</p>
          <p>Review the list before uploading. Add more images while checks run and confirm those separately. Keep this tab open. Checks run in parallel on desktop and one at a time on small screens, with a limit of about five requests a minute. Rate-limited checks retry once automatically.</p>
          <p>The CSV includes every listed image, even if filtered out. A blank signal field means there is no result yet. A check with no detected signal cannot prove human authorship.</p>
          <h2 className="pt-3 font-display text-2xl font-bold text-foreground">Why can the two results disagree?</h2>
          <p>A messaging app may discard the credentials while preserving the watermark. A camera can also sign a photo without using OpenAI. Learn <Link href="/blog/does-removing-metadata-remove-synthid">why SynthID can survive metadata removal</Link> and <Link href="/remove-metadata-from-chatgpt-images">what a ChatGPT download contains</Link>.</p>
          <h2 className="pt-3 font-display text-2xl font-bold text-foreground">Can this prove a photo is real?</h2>
          <p>No. A match is evidence that OpenAI tools processed the image. It cannot identify the author or establish whether the scene happened. A negative check leaves other AI tools and older images unaccounted for. For Google and other supported providers, use <a href="https://synthid.com/">Google’s SynthID Detector</a>.</p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
