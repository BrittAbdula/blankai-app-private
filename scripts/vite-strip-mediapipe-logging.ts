import type { Plugin } from "vite";

// MediaPipe Tasks creates a usage logger for every task and sends its records
// to this host when the task closes (and every 60 s). It has no public opt-out.
export const MEDIAPIPE_LOG_HOST = "odml.pa.googleapis.com";

// The minified factory step that attaches the logger to a new task:
//   ,function(t,e){e=e.runningMode??"";var r=t.h.Sa();t.o=new Nh(t.D(),e,r)}(t,n)
// Every later use of the logger is null-checked, so leaving it out is safe.
const ATTACH_LOGGER =
  /,function\((\w+),(\w+)\)\{\2=\2\.runningMode\?\?"";var (\w+)=\1\.\w+\.\w+\(\);\1\.\w+=new \w+\(\1\.\w+\(\),\2,\3\)\}\(\w+,\w+\)/g;

export function stripMediapipeLogger(code: string): string {
  const matches = code.match(ATTACH_LOGGER)?.length ?? 0;
  if (matches !== 1)
    throw new Error(
      `Expected one MediaPipe usage logger to remove, found ${matches}. ` +
        "@mediapipe/tasks-vision has changed: update scripts/vite-strip-mediapipe-logging.ts."
    );
  return code.replace(ATTACH_LOGGER, "");
}

/** Keeps face detection from reporting usage to Google. Fails the build if it cannot. */
export function stripMediapipeLogging(): Plugin {
  return {
    name: "strip-mediapipe-logging",
    enforce: "pre",
    // Pre-bundled dependencies skip transforms, so the dev server would still log.
    config: () => ({ optimizeDeps: { exclude: ["@mediapipe/tasks-vision"] } }),
    transform(code, id) {
      if (!/\/@mediapipe\/tasks-vision\/vision_bundle\.\w+(\?|$)/.test(id))
        return;
      return { code: stripMediapipeLogger(code), map: null };
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk" && file.code.includes(MEDIAPIPE_LOG_HOST))
          this.error(`${file.fileName} still contains ${MEDIAPIPE_LOG_HOST}.`);
      }
    },
  };
}
