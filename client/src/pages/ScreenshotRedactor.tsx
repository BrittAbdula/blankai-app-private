import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Download,
  ImagePlus,
  ScanFace,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { usePageMeta } from "@/hooks/usePageMeta";
import { webAppJsonLd } from "@/lib/site";
import {
  clampRegion,
  exportRedacted,
  type Region,
} from "@/lib/privacyRedaction";

const description =
  "Hide phone numbers, email addresses and faces in screenshots locally. Review suggestions, draw your own areas and export a redacted PNG without embedded metadata.";
const button =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted/50 disabled:opacity-40 disabled:cursor-not-allowed";

export default function ScreenshotRedactor() {
  usePageMeta({
    title: "Screenshot Redactor — Hide Private Information Locally | BlankAI",
    description,
    canonical: "/screenshot-redactor",
    jsonLd: webAppJsonLd({
      name: "Screenshot Redactor",
      path: "/screenshot-redactor",
      description,
    }),
  });
  const input = useRef<HTMLInputElement>(null);
  const displayed = useRef<HTMLImageElement>(null);
  const job = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const [source, setSource] = useState<{
    image: HTMLImageElement;
    url: string;
    name: string;
  } | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [chinese, setChinese] = useState(false);
  const [draft, setDraft] = useState<Region | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const active = regions.find(r => r.id === selected);
  const enabled = regions.filter(r => r.enabled).length;

  useEffect(
    () => () => {
      job.current++;
      controller.current?.abort();
    },
    []
  );
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.url);
    },
    [source]
  );

  function changeRegions(next: Region[]) {
    setRegions(next);
    setReviewed(false);
  }
  async function load(file: File) {
    const id = ++job.current;
    controller.current?.abort();
    setError("");
    setWarnings([]);
    setStatus("");
    setSource(null);
    setRegions([]);
    setSelected(null);
    setReviewed(false);
    setDraft(null);
    start.current = null;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setBusy(false);
      setError("Choose a PNG, JPG or WebP screenshot.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setBusy(false);
      setError("Choose an image smaller than 25 MB.");
      return;
    }
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (id !== job.current) {
        URL.revokeObjectURL(url);
        return;
      }
      if (image.naturalWidth * image.naturalHeight > 24_000_000)
        throw new Error("Choose an image below 24 megapixels.");
      setSource({ image, url, name: file.name });
      setStatus("Ready. Scan for suggestions or draw areas on the image.");
    } catch (e) {
      URL.revokeObjectURL(url);
      if (id === job.current)
        setError(
          e instanceof Error ? e.message : "This image could not be opened."
        );
    } finally {
      if (id === job.current) setBusy(false);
    }
  }
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find(f =>
        f.type.startsWith("image/")
      );
      if (file) {
        event.preventDefault();
        void load(file);
      }
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);

  async function scan() {
    if (!source || busy) return;
    const id = ++job.current;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setWarnings([]);
    setReviewed(false);
    try {
      const { detectPrivateRegions } = await import("@/lib/privacyDetection");
      if (id !== job.current) return;
      const result = await detectPrivateRegions(
        source.image,
        chinese,
        abort.signal,
        message => {
          if (id === job.current) setStatus(message);
        }
      );
      if (id !== job.current) return;
      setRegions(previous => [
        ...previous.filter(r => r.kind === "Manual"),
        ...result.regions,
      ]);
      setSelected(null);
      setWarnings(result.warnings);
      setStatus(
        result.regions.length
          ? `Found ${result.regions.length} suggested areas. Review every area before exporting.`
          : "No suggestions found. Check the image and add any private areas manually."
      );
    } catch (e) {
      if (id === job.current)
        setError(
          "Scan could not finish. You can still draw and hide areas manually."
        );
    } finally {
      if (id === job.current) setBusy(false);
    }
  }
  function cancel() {
    job.current++;
    controller.current?.abort();
    setBusy(false);
    setStatus("Scan cancelled. You can still add areas manually.");
  }
  async function download() {
    if (!source || !reviewed || !enabled || busy) return;
    const id = ++job.current;
    setBusy(true);
    setError("");
    try {
      const blob = await exportRedacted(source.image, regions);
      if (id !== job.current) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${source.name.replace(/\.[^.]+$/, "")}-redacted.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setStatus("Exported a flattened PNG. Output metadata check passed.");
    } catch (e) {
      if (id === job.current)
        setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      if (id === job.current) setBusy(false);
    }
  }
  function point(event: PointerEvent) {
    const bounds = displayed.current!.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          source!.image.naturalWidth,
          ((event.clientX - bounds.left) / bounds.width) *
            source!.image.naturalWidth
        )
      ),
      y: Math.max(
        0,
        Math.min(
          source!.image.naturalHeight,
          ((event.clientY - bounds.top) / bounds.height) *
            source!.image.naturalHeight
        )
      ),
    };
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!source || busy || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = point(event);
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || !source || busy) return;
    const p = point(event),
      s = start.current;
    setDraft({
      id: "draft",
      kind: "Manual",
      enabled: true,
      x: Math.min(s.x, p.x),
      y: Math.min(s.y, p.y),
      width: Math.abs(p.x - s.x),
      height: Math.abs(p.y - s.y),
    });
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!start.current || !source) return;
    const p = point(event),
      s = start.current;
    if (Math.abs(p.x - s.x) >= 3 && Math.abs(p.y - s.y) >= 3) {
      const r: Region = {
        id: crypto.randomUUID(),
        kind: "Manual",
        enabled: true,
        ...clampRegion(
          {
            x: Math.min(s.x, p.x),
            y: Math.min(s.y, p.y),
            width: Math.abs(p.x - s.x),
            height: Math.abs(p.y - s.y),
          },
          source.image.naturalWidth,
          source.image.naturalHeight
        ),
      };
      changeRegions([...regions, r]);
      setSelected(r.id);
    }
    start.current = null;
    setDraft(null);
  }
  function addArea() {
    if (!source) return;
    const r: Region = {
      id: crypto.randomUUID(),
      kind: "Manual",
      enabled: true,
      ...clampRegion(
        {
          x: source.image.naturalWidth * 0.25,
          y: source.image.naturalHeight * 0.25,
          width: source.image.naturalWidth * 0.25,
          height: source.image.naturalHeight * 0.15,
        },
        source.image.naturalWidth,
        source.image.naturalHeight
      ),
    };
    changeRegions([...regions, r]);
    setSelected(r.id);
  }
  async function example() {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 640;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#f5f7fa";
    c.fillRect(0, 0, 1100, 640);
    c.fillStyle = "#112038";
    c.font = "bold 38px Arial";
    c.fillText("Support request", 65, 90);
    c.font = "28px Arial";
    c.fillText("Please send my order update to:", 65, 200);
    c.fillText("alex@example.com", 65, 280);
    c.fillText("Phone: +1 (415) 555-0123", 65, 360);
    c.fillStyle = "#536275";
    c.font = "22px Arial";
    c.fillText("Example screenshot — fictional contact details", 65, 550);
    const blob = await new Promise<Blob>(resolve =>
      canvas.toBlob(b => resolve(b!), "image/png")
    );
    await load(new File([blob], "example.png", { type: "image/png" }));
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="container pt-28 pb-20">
        <div className="mb-8 max-w-2xl">
          <p className="text-cyan text-xs font-mono-custom uppercase tracking-widest mb-3">
            Local privacy tools
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold mb-3">
            Screenshot redactor
          </h1>
          <p className="text-muted-foreground">
            Find emails, phone numbers and faces. Review the areas to hide, then
            save a clean copy.
          </p>
          <p className="mt-3 text-sm flex items-center gap-2 text-cyan">
            <ShieldCheck size={16} /> Your image stays on this device.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Choose screenshot"
          className="sr-only"
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) void load(file);
            event.target.value = "";
          }}
        />
        {!source ? (
          <div
            className="border border-dashed border-border rounded-2xl py-20 text-center px-6"
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              if (e.dataTransfer.files[0]) void load(e.dataTransfer.files[0]);
            }}
          >
            <ImagePlus className="mx-auto text-cyan mb-5" size={36} />
            <h2 className="text-xl font-semibold mb-2">
              Choose or paste a screenshot
            </h2>
            <p className="text-muted-foreground text-sm mb-6">
              PNG, JPG or WebP · Up to 25 MB and 24 megapixels
            </p>
            <button
              className={`${button} bg-cyan text-navy hover:bg-cyan/90`}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Choose image
            </button>
            <button
              className={`${button} ml-3`}
              disabled={busy}
              onClick={() => void example()}
            >
              Try example
            </button>
            <p className="text-xs text-muted-foreground mt-5">
              You can also drop an image here.
            </p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
            <section className="min-w-0" aria-label="Image workspace">
              <div className="flex flex-wrap gap-2 mb-4 items-center">
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  Change image
                </button>
                <button className={button} disabled={busy} onClick={addArea}>
                  Add area
                </button>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    cancel();
                    setSource(null);
                    setRegions([]);
                    setReviewed(false);
                    setStatus("");
                  }}
                >
                  Clear image
                </button>
                <span className="text-xs text-muted-foreground">
                  {source.image.naturalWidth} × {source.image.naturalHeight}
                </span>
              </div>
              <div className="rounded-xl bg-muted/30 border border-border p-3 text-center overflow-hidden">
                <div
                  className="relative inline-block max-w-full align-top touch-none select-none cursor-crosshair"
                  data-testid="redaction-surface"
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={pointerUp}
                  onPointerCancel={() => {
                    start.current = null;
                    setDraft(null);
                  }}
                >
                  <img
                    ref={displayed}
                    src={source.url}
                    alt="Screenshot being redacted"
                    draggable={false}
                    className="block max-w-full max-h-[70vh] w-auto"
                  />
                  {[...regions, ...(draft ? [draft] : [])].map((r, i) => (
                    <div
                      key={r.id}
                      data-region={r.kind}
                      className={`absolute pointer-events-none ${r.enabled ? "bg-black" : "border-2 border-dashed border-cyan"} ${selected === r.id || r.id === "draft" ? "outline outline-2 outline-cyan" : ""}`}
                      style={{
                        left: `${(r.x / source.image.naturalWidth) * 100}%`,
                        top: `${(r.y / source.image.naturalHeight) * 100}%`,
                        width: `${(r.width / source.image.naturalWidth) * 100}%`,
                        height: `${(r.height / source.image.naturalHeight) * 100}%`,
                      }}
                    >
                      <span className="absolute left-0 top-0 bg-cyan text-navy text-[10px] leading-none px-1 py-0.5">
                        {i + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Drag across the image to add a rectangle. On touch screens, draw
                with one finger. “Add area” and the coordinate fields also work
                with a keyboard.
              </p>
            </section>
            <aside className="border-t lg:border-t-0 lg:border-l border-border pt-5 lg:pt-0 lg:pl-6">
              <h2 className="font-semibold text-lg mb-3">
                Review private areas
              </h2>
              <label className="flex items-center gap-2 text-sm mb-3">
                <input
                  type="checkbox"
                  checked={chinese}
                  disabled={busy}
                  onChange={e => setChinese(e.target.checked)}
                />{" "}
                Include Simplified Chinese text
              </label>
              <button
                className={`${button} w-full border-cyan/40 text-cyan`}
                disabled={busy}
                onClick={() => void scan()}
              >
                <ScanFace size={17} /> Scan for private details
              </button>
              <p className="text-xs text-muted-foreground mt-2">
                First scan downloads local recognition models. Detection can
                miss details or suggest extra areas; review the whole image.
              </p>
              {busy && (
                <button className={`${button} mt-3 w-full`} onClick={cancel}>
                  <X size={15} /> Cancel
                </button>
              )}
              <div
                className="my-5 space-y-2 max-h-64 overflow-y-auto"
                aria-label="Detected areas"
              >
                {!regions.length && (
                  <p className="text-sm text-muted-foreground">
                    No areas yet. Scan or add one manually.
                  </p>
                )}
                {regions.map((r, i) => (
                  <div
                    key={r.id}
                    className={`flex items-center gap-2 rounded-lg px-2 py-2 ${selected === r.id ? "bg-cyan/10" : "bg-muted/30"}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Hide ${r.kind} ${i + 1}`}
                      checked={r.enabled}
                      disabled={busy}
                      onChange={e =>
                        changeRegions(
                          regions.map(x =>
                            x.id === r.id
                              ? { ...x, enabled: e.target.checked }
                              : x
                          )
                        )
                      }
                    />
                    <button
                      className="flex-1 text-left text-sm py-1"
                      disabled={busy}
                      onClick={() => setSelected(r.id)}
                    >
                      {i + 1}. {r.kind}
                    </button>
                    <button
                      className="p-2 text-muted-foreground hover:text-foreground"
                      aria-label={`Remove area ${i + 1}`}
                      disabled={busy}
                      onClick={() => {
                        changeRegions(regions.filter(x => x.id !== r.id));
                        if (selected === r.id) setSelected(null);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
              {active && (
                <fieldset
                  disabled={busy}
                  className="grid grid-cols-2 gap-3 mb-5"
                >
                  <legend className="text-sm mb-2">
                    Adjust selected area (pixels)
                  </legend>
                  {(["x", "y", "width", "height"] as const).map(key => (
                    <label
                      key={key}
                      className="text-xs text-muted-foreground capitalize"
                    >
                      {key}
                      <input
                        type="number"
                        min={key === "x" || key === "y" ? 0 : 1}
                        max={
                          key === "x" || key === "width"
                            ? source.image.naturalWidth
                            : source.image.naturalHeight
                        }
                        value={active[key]}
                        className="w-full bg-background border border-border rounded px-2 py-2 mt-1 text-foreground"
                        onChange={e => {
                          const value = e.target.valueAsNumber;
                          if (!Number.isFinite(value)) return;
                          changeRegions(
                            regions.map(r =>
                              r.id === active.id
                                ? {
                                    ...r,
                                    ...clampRegion(
                                      { ...r, [key]: value },
                                      source.image.naturalWidth,
                                      source.image.naturalHeight
                                    ),
                                  }
                                : r
                            )
                          );
                        }}
                      />
                    </label>
                  ))}
                </fieldset>
              )}
              <label className="flex items-start gap-2 text-sm border-t border-border pt-4">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={reviewed}
                  disabled={busy || !enabled}
                  onChange={e => setReviewed(e.target.checked)}
                />{" "}
                I reviewed the full image and selected every area I want to
                hide.
              </label>
              <button
                className={`${button} w-full mt-4 bg-cyan text-navy hover:bg-cyan/90`}
                disabled={busy || !reviewed || !enabled}
                onClick={() => void download()}
              >
                <Download size={16} /> Download redacted PNG
              </button>
              <p className="text-xs text-muted-foreground mt-2">
                {enabled} area{enabled === 1 ? "" : "s"} selected. Solid black
                pixels are baked into the export; embedded metadata is removed
                and re-checked.
              </p>
            </aside>
          </div>
        )}
        <div
          role="status"
          aria-live="polite"
          className="text-sm text-muted-foreground mt-5"
        >
          {status}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-300 mt-3">
            {error}
          </p>
        )}
        {warnings.map(w => (
          <p key={w} role="alert" className="text-sm text-amber-200 mt-3">
            {w}
          </p>
        ))}
        <p className="mt-10 text-sm text-muted-foreground max-w-3xl">
          Automatic suggestions cover email addresses, phone-like numbers and
          faces. Addresses, account names, QR codes and other private details
          need manual review. The original file is unchanged. No image or
          recognized text is uploaded or saved by this tool.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
