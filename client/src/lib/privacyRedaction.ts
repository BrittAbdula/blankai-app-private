import { residualFindings, scanMetadata } from "./metadataScan";

export interface Region {
  id: string;
  kind: "Email" | "Phone" | "Face" | "Manual";
  x: number;
  y: number;
  width: number;
  height: number;
  enabled: boolean;
}
export interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export function clampRegion(
  rect: Pick<Region, "x" | "y" | "width" | "height">,
  width: number,
  height: number
) {
  const x = Math.max(0, Math.min(width - 1, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(height - 1, Math.floor(rect.y)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(width - x, Math.ceil(rect.width))),
    height: Math.max(1, Math.min(height - y, Math.ceil(rect.height))),
  };
}

// Match across OCR word boundaries; retain only geometry, never the recognized text.
export function privateTextRegions(
  lines: { words: OcrWord[] }[],
  width: number,
  height: number
): Region[] {
  const regions: Region[] = [];
  for (const line of lines) {
    let text = "";
    const spans = line.words.map(word => {
      const start = text.length;
      text += word.text.replace(/[０-９＠．]/g, c =>
        String.fromCharCode(c.charCodeAt(0) - 0xfee0)
      );
      const end = text.length;
      text += " ";
      return { start, end, word };
    });
    const patterns: [Region["kind"], RegExp][] = [
      ["Email", /[A-Z0-9._%+-]+\s*@\s*[A-Z0-9-]+(?:\s*\.\s*[A-Z0-9-]+)+/gi],
      ["Phone", /\+?\d[\d\s().-]{5,}\d/g],
    ];
    for (const [kind, pattern] of patterns) {
      for (const match of Array.from(text.matchAll(pattern))) {
        const count = match[0].replace(/\D/g, "").length;
        if (kind === "Phone" && (count < 7 || count > 15)) continue;
        const words = spans
          .filter(
            s =>
              s.end > match.index! && s.start < match.index! + match[0].length
          )
          .map(s => s.word);
        if (!words.length) continue;
        const x = Math.min(...words.map(w => w.bbox.x0)) - 3;
        const y = Math.min(...words.map(w => w.bbox.y0)) - 3;
        regions.push({
          id: crypto.randomUUID(),
          kind,
          enabled: true,
          ...clampRegion(
            {
              x,
              y,
              width: Math.max(...words.map(w => w.bbox.x1)) - x + 3,
              height: Math.max(...words.map(w => w.bbox.y1)) - y + 3,
            },
            width,
            height
          ),
        });
      }
    }
  }
  return regions;
}

export async function exportRedacted(
  image: HTMLImageElement,
  regions: Region[]
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot export images.");
  ctx.drawImage(image, 0, 0);
  ctx.fillStyle = "#000000";
  for (const region of regions.filter(r => r.enabled)) {
    const r = clampRegion(region, canvas.width, canvas.height);
    ctx.fillRect(r.x, r.y, r.width, r.height);
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error("Image export failed."))),
      "image/png"
    )
  );
  const scan = await scanMetadata(blob);
  if (scan.status !== "complete" || residualFindings(scan).length)
    throw new Error("The exported image did not pass its metadata check.");
  return blob;
}
