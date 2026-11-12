// Self-host inference assets so no image or OCR text is sent to a model provider.
import { createRequire } from "node:module";
import { cp, mkdir, readdir, copyFile } from "node:fs/promises";
import path from "node:path";
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const dest = path.join(root, "client/public/privacy-assets/v1");
await mkdir(dest, { recursive: true });
const ocr = path.dirname(require.resolve("tesseract.js/package.json"));
const core = path.dirname(
  createRequire(require.resolve("tesseract.js")).resolve(
    "tesseract.js-core/package.json"
  )
);
await mkdir(path.join(dest, "ocr"), { recursive: true });
await copyFile(
  path.join(core, "LICENSE"),
  path.join(dest, "ocr/CORE-LICENSE.txt")
);
await copyFile(
  path.join(ocr, "dist/worker.min.js"),
  path.join(dest, "ocr/worker.min.js")
);
await copyFile(
  path.join(ocr, "dist/worker.min.js.LICENSE.txt"),
  path.join(dest, "ocr/LICENSE.txt")
);
for (const file of await readdir(core)) {
  if (/\.wasm(\.js)?$/.test(file))
    await copyFile(path.join(core, file), path.join(dest, "ocr", file));
}
for (const lang of ["eng", "chi_sim"]) {
  const dir = path.dirname(
    require.resolve(`@tesseract.js-data/${lang}/package.json`)
  );
  await copyFile(
    path.join(dir, `4.0.0_best_int/${lang}.traineddata.gz`),
    path.join(dest, "ocr", `${lang}.traineddata.gz`)
  );
}
const vision = path.dirname(require.resolve("@mediapipe/tasks-vision"));
await cp(path.join(vision, "wasm"), path.join(dest, "vision"), {
  recursive: true,
});
await copyFile(
  path.join(root, "assets/models/blaze_face_short_range.tflite"),
  path.join(dest, "face.tflite")
);
console.log("Prepared local privacy detection assets.");
