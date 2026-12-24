import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

/**
 * heic2any converts YCbCr to RGB as limited-range video. HEIC photos are stored
 * full range (the default in the HEIF still-image profile), so shadows and
 * highlights came out clipped and contrast about 13% too strong. This swaps the
 * constants for the full-range ones while bundling. A library update that
 * changes the code fails the build instead of silently bringing the error back.
 */
const CONSTANTS: [string, string][] = [
  ["1.164*(k[t+f]-16)", "k[t+f]"],
  ["A+1.596*r", "A+1.402*r"],
  ["A-.813*r-.391*e", "A-.714136*r-.344136*e"],
  ["A+2.018*e", "A+1.772*e"],
];

const TARGET = /[\\/]heic2any[\\/]dist[\\/]heic2any\.js$/;

function toFullRange(code: string): string {
  for (const [from, to] of CONSTANTS) {
    const parts = code.split(from);
    if (parts.length !== 3) throw new Error(`heic2any changed: expected "${from}" twice, found ${parts.length - 1}`);
    code = parts.join(to);
  }
  return code;
}

export function heicFullRange(): Plugin {
  return {
    name: "heic-full-range",
    enforce: "pre",
    config: () => ({
      // The dev server bundles dependencies with esbuild, outside `transform`.
      optimizeDeps: {
        esbuildOptions: {
          plugins: [
            {
              name: "heic-full-range",
              setup(build) {
                build.onLoad({ filter: TARGET }, async ({ path }) => ({
                  contents: toFullRange(await readFile(path, "utf8")),
                  loader: "js",
                }));
              },
            },
          ],
        },
      },
    }),
    transform(code, id) {
      // Ids with a query are the CommonJS plugin's wrappers, not the library itself.
      if (TARGET.test(id)) return { code: toFullRange(code), map: null };
    },
  };
}
