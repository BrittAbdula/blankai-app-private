import type { Worker } from "tesseract.js";
import type { FaceDetector } from "@mediapipe/tasks-vision";
import {
  clampRegion,
  privateTextRegions,
  type Region,
} from "./privacyRedaction";

const ASSETS = "/privacy-assets/v1";
export async function detectPrivateRegions(
  image: HTMLImageElement,
  chinese: boolean,
  signal: AbortSignal,
  progress: (message: string) => void
) {
  let worker: Worker | undefined;
  let detector: FaceDetector | undefined;
  const check = () => {
    if (signal.aborted) throw new DOMException("Scan cancelled", "AbortError");
  };
  const abort = () => {
    void worker?.terminate();
  };
  signal.addEventListener("abort", abort, { once: true });
  const regions: Region[] = [];
  const warnings: string[] = [];
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  try {
    try {
      progress("Loading local text recognition…");
      const { createWorker, OEM, PSM } = await import("tesseract.js");
      check();
      worker = await createWorker(
        chinese ? "eng+chi_sim" : "eng",
        OEM.LSTM_ONLY,
        {
          workerPath: `${ASSETS}/ocr/worker.min.js`,
          corePath: `${ASSETS}/ocr`,
          langPath: `${ASSETS}/ocr`,
          workerBlobURL: false,
          logger: event => {
            if (!signal.aborted)
              progress(
                event.status === "recognizing text"
                  ? `Reading text… ${Math.round(event.progress * 100)}%`
                  : "Loading local text recognition…"
              );
          },
        }
      );
      check();
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const { data } = await worker.recognize(
        image,
        {},
        { blocks: true, text: false }
      );
      check();
      const lines =
        data.blocks?.flatMap(b => b.paragraphs.flatMap(p => p.lines)) ?? [];
      regions.push(...privateTextRegions(lines, width, height));
    } catch (error) {
      check();
      warnings.push(
        "Text recognition could not finish. Add text areas manually or retry."
      );
    } finally {
      await worker?.terminate();
      worker = undefined;
    }
    check();
    try {
      progress("Checking faces locally…");
      const { FaceDetector, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );
      const vision = await FilesetResolver.forVisionTasks(`${ASSETS}/vision`);
      check();
      detector = await FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `${ASSETS}/face.tflite`,
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.4,
      });
      check();
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1600 / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const detection of detector.detect(canvas).detections) {
        const b = detection.boundingBox;
        if (!b) continue;
        const sx = width / canvas.width,
          sy = height / canvas.height;
        regions.push({
          id: crypto.randomUUID(),
          kind: "Face",
          enabled: true,
          ...clampRegion(
            {
              x: (b.originX - b.width * 0.15) * sx,
              y: (b.originY - b.height * 0.2) * sy,
              width: b.width * 1.3 * sx,
              height: b.height * 1.4 * sy,
            },
            width,
            height
          ),
        });
      }
    } catch (error) {
      check();
      warnings.push(
        "Face detection could not finish. Add face areas manually or retry."
      );
    }
    check();
    return { regions, warnings };
  } finally {
    signal.removeEventListener("abort", abort);
    await worker?.terminate();
    detector?.close();
  }
}
