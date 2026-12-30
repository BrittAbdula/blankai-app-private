import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Download, FileVideo, Film, Fingerprint, LoaderCircle, LockKeyhole, MapPin, ScanLine, Upload, X } from "lucide-react";
import { Link } from "wouter";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { usePageMeta } from "@/hooks/usePageMeta";
import { trackEvent } from "@/lib/analytics";
import { breadcrumbJsonLd, webAppJsonLd } from "@/lib/site";
import { formatBytes } from "@/lib/imageProcessor";
import { cleanVideo, scanVideo, videoTags, type VideoScan, type VideoTag } from "@/lib/videoMetadata";
import type { VideoCredential } from "@/lib/videoCredentials";

const path = "/video-metadata-remover";
const title = "Video Metadata Remover";
const description = "Check MP4 and MOV videos for AI source declarations, C2PA credentials and GPS. Remove selected metadata locally without re-encoding video or audio.";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg gradient-cyan px-5 py-3 text-sm font-semibold text-navy transition-opacity hover:opacity-90 disabled:opacity-45";
const tags = Object.keys(videoTags) as VideoTag[];

const credentialStatus = {
  Trusted: "Valid signature from a trusted signer",
  Valid: "Valid signature. Signer trust not established",
  Invalid: "Invalid credentials. Do not rely on these claims",
  unreadable: "C2PA data found. Could not verify it locally",
  large: "C2PA data found. Verification is limited to 1 GB",
};

async function verify(file: Blob, scan: VideoScan): Promise<VideoCredential | undefined> {
  if (!scan.fields.some(f => f.key === "c2pa")) return;
  try {
    const { checkCredential } = await import("@/lib/videoCredentials");
    // Some browsers block worker startup without rejecting the SDK promise.
    let timer: number | undefined;
    try {
      return await Promise.race([
        checkCredential(file, scan.format),
        new Promise<VideoCredential>(resolve => {
          timer = window.setTimeout(() => resolve({ state: "unreadable" }), 60000);
        }),
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return { state: "unreadable" };
  }
}

function sourceSummary(sources: string[]) {
  if (sources.includes("trainedAlgorithmicMedia")) return "AI generation declared";
  if (sources.includes("generativeEdit")) return "Generative AI edit declared";
  if (sources.includes("compositeWithTrainedAlgorithmicMedia")) return "AI-generated elements declared";
  if (sources.includes("AIGC")) return "AIGC label found";
  if (sources.includes("digitalCapture")) return "Camera capture declared";
  if (sources.includes("digitalCreation")) return "Digital creation declared";
  if (sources.includes("algorithmicMedia") || sources.includes("compositeSynthetic")) return "Synthetic media declared";
  return "No recognized AI declaration";
}

type Report = { scan: VideoScan; credential?: VideoCredential };

function Origin({ scan, credential }: Report) {
  const claims = credential && "sources" in credential ? credential : undefined;
  const opened = useRef(false);
  return (
    <section className="space-y-2 break-words text-sm leading-6 text-slate-400">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
        <Fingerprint aria-hidden className="size-5 text-cyan" /> AI source check
      </h2>
      {credential ? (
        <>
          <p className={claims && claims.state !== "Invalid" ? "text-foreground" : "text-amber-200"}>
            C2PA · {credentialStatus[credential.state]}
          </p>
          {claims && <p>Credential · {sourceSummary(claims.sources)}
            {claims.tool && <><br />Tool · {claims.tool.slice(0, 100)}</>}
            {claims.signer && <><br />Signer · {claims.signer.slice(0, 100)}</>}
          </p>}
        </>
      ) : <p>No embedded C2PA credentials found.{!scan.sources.length && " No recognized AI declaration in the inspected tags."}</p>}
      {scan.sources.length > 0 && <p className="text-foreground">File tags · {sourceSummary(scan.sources)}</p>}
      <p>Metadata can be missing or edited. This check can’t prove a video is real or detect watermarks in the picture or sound.</p>
      <details onToggle={e => {
        if (!e.currentTarget.open || opened.current) return;
        opened.current = true;
        trackEvent("video_ai_details_open");
      }}>
        <summary className="cursor-pointer text-cyan hover:underline">How to read this result</summary>
        <p>A camera or an editor can sign a video. Check what the signer declares about AI generation or editing. Unsigned file tags can be changed independently. If no declaration is found, the source is unknown.</p>
      </details>
    </section>
  );
}

function Preview({ file }: { file: File }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return unavailable ? (
    <p className="rounded-lg bg-muted p-4 text-sm leading-6 text-slate-400">This browser can’t preview the video. The metadata check works independently.</p>
  ) : (
    <video ref={ref} controls muted playsInline preload="metadata" aria-label="Original video preview"
      className="aspect-video max-h-60 w-full rounded-lg bg-black object-contain"
      onError={() => setUnavailable(true)} onLoadedMetadata={e => setUnavailable(!e.currentTarget.videoWidth)} />
  );
}

function Review({ file, original, clear }: { file: File; original: Report; clear: () => void }) {
  const { scan, credential } = original;
  const found = tags.filter(tag => scan.fields.some(f => f.key === tag));
  const defaults = found.filter(tag => tag !== "c2pa" && tag !== "aigc" && (tag !== "xmp" || scan.xmpLocation));
  const [selected, setSelected] = useState(defaults);
  const [output, setOutput] = useState<(Report & { file: Blob }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const gps = selected.includes("location") || (scan.xmpLocation && selected.includes("xmp"));
  const metadata = selected.some(tag => tag !== "location");
  const cleanup = {
    video_cleanup_scope: gps ? (metadata ? "gps_metadata" : "gps") : "metadata",
    video_selection: selected.length === defaults.length && defaults.every(tag => selected.includes(tag)) ? "default" : "custom",
  };

  async function clean() {
    setBusy(true);
    setError("");
    try {
      const copy = await cleanVideo(file, scan, selected);
      setOutput({ ...copy, credential: await verify(copy.file, copy.scan) });
      trackEvent(`video_${cleanup.video_cleanup_scope}_removed`, cleanup);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify the copy. Your original is unchanged.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!output) return;
    const link = document.createElement("a");
    link.download = file.name.replace(/\.(mov|mp4)$/i, "") + "-clean." + output.scan.format;
    link.href = URL.createObjectURL(output.file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    trackEvent("video_download_click", cleanup);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="flex items-center gap-3 border-b border-border pb-4 text-sm">
        <FileVideo aria-hidden className="size-5 shrink-0 text-cyan" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{file.name}</p>
          <p className="text-xs text-slate-400">{scan.format.toUpperCase()} · {formatBytes(file.size)} · Original</p>
        </div>
        <button onClick={clear} aria-label="Choose another video" className="flex min-h-10 items-center gap-1.5 px-2 text-slate-400 hover:text-cyan">
          <X aria-hidden className="size-4" /> Change
        </button>
      </div>
      <div className="mt-5 grid gap-7 md:grid-cols-[.9fr_1.1fr] md:gap-9">
        <div className="min-w-0 space-y-5">
          <Preview file={file} />
          <Origin {...original} />
        </div>
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold" role="status">
              {output ? "Copy checked" : scan.readOnly ? "Detected metadata" : "Choose what to remove"}
            </h2>
            {found.length > 0 && !scan.readOnly && !output && <button disabled={busy}
              className="text-sm font-medium text-cyan hover:underline"
              onClick={() => setSelected(selected.length === found.length ? [] : found)}>
              {selected.length === found.length ? "Deselect all" : "Select all"}
            </button>}
          </div>
          {!found.length && <p className="text-sm text-slate-400">No supported tags to remove.</p>}
          {scan.readOnly && <p className="text-sm leading-6 text-amber-200">{scan.readOnly}</p>}
          <div className="divide-y divide-border border-y border-border">
            {found.map(key => {
              const values = Array.from(new Set(scan.fields.filter(f => f.key === key && f.value).map(f => f.value)));
              const removed = output && !output.scan.fields.some(f => f.key === key);
              return (
                <label key={key} className={`flex min-h-12 items-center gap-3 py-3 text-sm ${!output && !scan.readOnly ? "cursor-pointer hover:text-cyan" : ""}`}>
                  {!output && !scan.readOnly &&
                    <input type="checkbox" aria-label={videoTags[key]} checked={selected.includes(key)} disabled={busy}
                      className="size-4 shrink-0 accent-cyan"
                      onChange={e => setSelected(e.target.checked ? [...selected, key] : selected.filter(v => v !== key))} />}
                  <span className="min-w-0 flex-1 break-words">{videoTags[key]}
                    {key === "xmp" && <span className="block text-xs leading-5 text-slate-400">
                      {scan.xmpLocation ? "Contains location fields. " : ""}Removes the entire packet, including any credits.
                    </span>}
                    {!output && values.length > 0 && <span className="block text-xs leading-5 text-slate-400">{values.slice(0, 3).join(" · ")}</span>}
                  </span>
                  {output && <span className={removed ? "flex items-center gap-1 text-cyan" : "text-slate-400"}>
                    {removed && <Check className="size-4" aria-hidden />}{removed ? "Removed" : "Kept"}
                  </span>}
                </label>
              );
            })}
          </div>
          {!scan.readOnly && !found.includes("location") && !scan.xmpLocation && <p className="text-sm text-slate-400">No supported GPS tags found.</p>}
          {scan.notes.map(note => <p key={note} className="text-sm leading-5 text-slate-400">{note}</p>)}
          {credential && !scan.readOnly && !output && <p className="text-sm leading-5 text-amber-200">
            {selected.includes("c2pa") ? "This removes the signed history from the copy." : "Editing even GPS can invalidate the signature. Retained credentials may contain private data."} Keep your original.
          </p>}
          {output?.credential && <p className="text-sm text-amber-200">Copy · {credentialStatus[output.credential.state]}</p>}
          {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
          {output ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-400">The selected tags are gone. Video and audio were copied without re-encoding.</p>
              <button onClick={download} className={primary + " w-full"}><Download aria-hidden className="size-4" /> Download clean copy</button>
              <button className="w-full py-1 text-sm text-cyan hover:underline" onClick={() => setOutput(null)}>Change selection</button>
            </div>
          ) : !scan.readOnly && found.length > 0 && (
            <button disabled={busy || !selected.length} onClick={clean} className={primary + " w-full"}>
              {busy ? <><LoaderCircle aria-hidden className="size-4 animate-spin" /> Checking copy…</> : "Remove selected metadata"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function VideoTool() {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [video, setVideo] = useState<{ file: File; original: Report } | null>(null);

  async function select(files: FileList) {
    if (busy || !files.length) return;
    const file = files[0];
    if (files.length > 1 || !/\.(mp4|mov)$/i.test(file.name)) {
      setError("Choose one MP4 or MOV video at a time.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const scan = await scanVideo(file);
      setVideo({ file, original: { scan, credential: await verify(file, scan) } });
      trackEvent("video_ai_check_completed");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this video.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="video" aria-label="Video inspection and cleaning" className="mt-8 scroll-mt-24">
      {video ? <Review {...video} clear={() => setVideo(null)} /> : (
        <div className="grid items-center gap-7 md:grid-cols-[1.5fr_1fr] md:gap-10">
          <input ref={input} type="file" className="hidden" aria-label="Video to check" accept=".mp4,.mov,video/mp4,video/quicktime"
            onChange={e => { if (e.target.files) void select(e.target.files); e.target.value = ""; }} />
          <button disabled={busy} onClick={() => input.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={e => { e.preventDefault(); setDragging(false); void select(e.dataTransfer.files); }}
            className={`group flex min-h-60 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-6 transition-colors sm:min-h-72 ${dragging ? "border-cyan bg-cyan/15" : "border-cyan/50 bg-cyan/5 hover:border-cyan hover:bg-cyan/10"}`}>
            {busy ? <LoaderCircle aria-hidden className="size-10 animate-spin text-cyan" /> :
              <Film aria-hidden strokeWidth={1.4} className="size-11 text-cyan transition-transform motion-safe:group-hover:-translate-y-1" />}
            <span className="font-display text-xl font-semibold" aria-live="polite">
              {busy ? "Checking video locally…" : dragging ? "Drop to inspect" : "Drop an MP4 or MOV here"}
            </span>
            {!busy && <span className={primary}><Upload aria-hidden className="size-4" /> Choose video</span>}
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <LockKeyhole aria-hidden className="size-3.5" /> Your video stays on this device
            </span>
          </button>
          <div className="divide-y divide-border">
            {[
              { icon: Fingerprint, name: "AI source check", text: "See what C2PA credentials and file tags say about how the video was made." },
              { icon: MapPin, name: "Location privacy", text: "Choose which GPS, device and recording details to remove." },
              { icon: ScanLine, name: "Lossless export", text: "Review the second scan before downloading a copy with unchanged audio and video." },
            ].map(({ icon: Icon, name, text }) => (
              <div key={name} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-cyan" />
                <div><h2 className="font-display font-semibold">{name}</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-400">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-amber-200">{error}</p>}
    </section>
  );
}

export default function VideoMetadataRemover() {
  usePageMeta({
    title: "Video Metadata Remover for MP4 & MOV | BlankAI", description, canonical: path,
    jsonLd: [
      webAppJsonLd({ name: title, path, description }),
      breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: title, path }]),
    ],
  });
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader toolAnchor="#video" />
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-24 sm:px-8 md:pt-28">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-slate-400">
          <Link href="/" className="hover:text-cyan">Home</Link><ChevronRight aria-hidden className="size-3" />
          <span aria-current="page">{title}</span>
        </nav>
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Video Metadata <span className="text-cyan">Remover</span></h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-400 sm:text-lg">
          Check your video for AI source labels and GPS location. Remove selected metadata without losing quality.
        </p>
        <VideoTool />
        <section className="mt-12 border-t border-border">
          {[
            ["Does the video contain AI-generated content?", "Look for an AI declaration in the active C2PA credential or XMP tags. Cameras also sign videos, so a signature alone doesn’t imply AI use. A missing declaration leaves the source unknown. This tool can’t detect or remove visible logos or invisible watermarks such as SynthID. Publishing and disclosure rules still apply."],
            ["What location data can I remove?", "The tool checks supported QuickTime location fields and flags GPS information in supported XMP packets. Removing an XMP packet removes its other fields too. Check any tags you keep. Private vendor data, separate GPS tracks and locations visible in the video may still reveal where it was recorded."],
            ["Why is the copy the same size?", "BlankAI clears selected fields in place in a new file. The original stays untouched. Empty space keeps playback data at its original offsets, preserving video quality, sound, timing and rotation. Technical playback fields and data inside encoded streams remain."],
            ["Which videos work?", "Choose one standard MP4 or MOV file. Fragmented videos and files with unsupported metadata tracks are read-only. A browser may be unable to preview some codecs, including HEVC, even when it can read the metadata. Embedded C2PA verification is limited to 1 GB and runs locally without contacting the issuer."],
          ].map(([question, answer]) => (
            <details key={question} className="group border-b border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-display font-semibold">
                {question}<ChevronDown aria-hidden className="size-4 shrink-0 text-cyan transition-transform group-open:rotate-180" />
              </summary>
              <p className="max-w-3xl pb-5 text-sm leading-6 text-slate-400">{answer}</p>
            </details>
          ))}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
