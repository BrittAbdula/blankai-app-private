# BlankAI

BlankAI is an image metadata cleaner focused on privacy-first, browser-only processing.

- Metadata scans, cleaning, comparisons and redaction stay on the device
- The Video Metadata Remover checks MP4 and MOV files locally and clears selected metadata without re-encoding
- The OpenAI Image Checker previews batches locally and uploads confirmed images individually
- JPG, PNG and WebP are cleaned without re-encoding, so the pixels stay identical
- Cloudflare Pages friendly deployment

Repository: [BrittAbdula/blankai-app](https://github.com/BrittAbdula/blankai-app)

## Features

- Scan images for metadata containers (EXIF, GPS, XMP, IPTC, C2PA manifests, PNG text chunks, China's AIGC label) by walking the real file structure
- Remove that metadata in the browser and re-scan every output to verify nothing carried over
- Copy JPG, PNG and WebP pictures unchanged by default, with color profile, orientation and animation, or choose JPEG/PNG/WebP and quality to convert
- Report files that could not be read or cleaned one by one, and finish the rest of the batch
- EXIF Viewer for inspecting and editing metadata, with the same provenance scan
- Image Diff for comparing original and processed output
- Local Screenshot Redactor: email/phone OCR, face suggestions, manual rectangles and flattened PNG export
- Batch processing (up to 20 images) with ZIP download
- HEIC/HEIF input via client-side conversion
- Generator, platform and format landing pages plus a blog, all prerendered to static HTML

## What it does not do

- It does not remove invisible watermarks such as SynthID, Meta's Content Seal or DWT-DCT watermarks. They are part of the pixels.
- It does not remove visible watermarks.
- It does not change platform disclosure rules for AI content.

## Supported Formats

- Input: JPG, JPEG, PNG, WEBP, AVIF, HEIC, HEIF
- Output: same as input for JPG, PNG and WebP; HEIC and AVIF become JPEG (PNG if transparent); converting other formats to WebP gives PNG in Safari

## How It Works

1. The browser reads the selected image locally.
2. `client/src/lib/metadataScan.ts` lists the metadata containers in the file.
3. For JPG, PNG and WebP, `client/src/lib/metadataStrip.ts` copies only the parts needed to show the picture. The compressed image data is not touched.
4. HEIC, AVIF and format conversions are decoded (HEIC natively in Safari, otherwise via heic2any), drawn onto a canvas and encoded into a new file. Photos with colors beyond sRGB are written in Display P3.
5. The output is scanned again and the report shows what was removed and whether anything remains.

## Stack

- Vite
- React 19
- TypeScript
- Tailwind CSS 4
- Wouter
- `exifr` for metadata inspection
- `heic2any` for client-side HEIC conversion
- `jszip` for multi-file ZIP export
- Express for the optional Node static server
- Cloudflare Pages for static hosting and one Pages Function for OpenAI verification

## Local Development

```bash
pnpm install
pnpm run dev
```

Useful commands:

- `pnpm run dev` starts the Vite dev server
- `pnpm run build` builds the client, prerenders every route, and bundles the small Node server
- `pnpm run prerender` prerenders routes into `dist/public/<route>.html` and writes `sitemap.xml` and `llms.txt` (needs Chrome; set `CHROME_PATH` if it is not in the default location)
- `pnpm run images` regenerates the OG image, icons and blog covers in `client/public/images`
- `pnpm run preview` previews the Vite client locally
- `pnpm run start` serves the built app through `server/index.ts`
- `pnpm run check` runs TypeScript checks
- `pnpm test` runs metadata scanner, lossless cleaning and provenance display regressions
- `pnpm run test:browser` verifies website and extension output in Chrome (set `CHROME_PATH` outside the default macOS location)
- `pnpm run format` runs Prettier

## Cloudflare Deployment

The repository already includes [`wrangler.jsonc`](./wrangler.jsonc) for Cloudflare Pages.

```bash
pnpm run cf:build
pnpm run cf:deploy
```

`cf:build` runs `vite build` and the prerender step. `cf:deploy` publishes `dist/public` to the `blankai-app` Pages project on the `main` (production) branch.

Routing: each route is a static `<route>.html` file, which Cloudflare Pages serves at `/<route>`. Unknown URLs return `404.html` with a real 404 status. Landing page content lives in `client/src/data/landingPages.ts`; blog posts in `client/src/data/blogPosts.ts`. New entries are routed, prerendered and added to the sitemap automatically.

## OpenAI Image Checker

At `/openai-image-checker`, select or drop up to 20 images. ZIP files are read locally with a 100 MiB archive limit, 200 entries and 100 MiB of extracted images per selection. Encrypted entries, nested archives, excessive compression and byte-identical duplicates are skipped. Adding images during verification leaves them in the preview until separately confirmed.

Verification sends one original JPEG, PNG, WebP or GIF up to 10 MiB per `POST /api/openai-image-check`. The server replaces the filename, sends unchanged bytes to the [OpenAI Content Provenance API](https://developers.openai.com/api/docs/guides/content-provenance) and returns separate C2PA and SynthID results. A negative result cannot establish authorship. The CSV snapshot includes all listed rows, with filenames off by default. The queue and reports live only in the open tab.

- In Cloudflare Pages, set `OPENAI_API_KEY` as an encrypted secret for the intended environment of `blankai-app` and deploy with the repository’s `functions/` directory. Never use a `VITE_` prefix for the key. The function returns 503 when the secret is absent.
- For a local Pages preview, set the secret in the ignored `.dev.vars`, then run `pnpm run cf:build` and `wrangler pages dev dist/public`. Vite and the optional Node server read the variable from the server process environment.
- Production Pages calls the private `blankai-verification-limit` Worker through `IMAGE_CHECK_LIMITER` before reading the file. The [Cloudflare rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) allows five verification requests per IP per 60 seconds per Cloudflare location. Counters are approximate. Excess requests get HTTP 429 with a 60-second retry hint. The service only receives the IP address. A missing or unavailable service fails closed with HTTP 503.
- The browser starts at most five requests per rolling 61 seconds, with up to two in flight on desktop or one below 768 px. HTTP 429 pauses the queue for `Retry-After` (default 60 seconds) and automatically retries the affected image once. Pausing and cancelling pending rows leave in-flight requests alone.
- Deploy the limiter before the first Pages release or when its settings change with `npx wrangler@4.177.0 deploy --config workers/verification-limit/wrangler.jsonc`. It has no public route. Local Vite, Node and loopback Pages previews do not use the production limiter.
- Run `pnpm test` and, after building, `pnpm run test:seo` for mock-only verification. Neither requires an OpenAI key.

### Image checker analytics

Use the `image_check_` event prefix in GA4. For batch adoption compare unique users or sessions with `batch_ready`, `batch_started`, `batch_completed` and `batch_export`. A queue becomes a batch at two valid images. Completion means all current rows have results. Export measures a CSV click and can include unfinished rows. Additional uploads can produce multiple events in a session.

Selection and usage events include `selected`, `zip_selected`, `preflight`, `appended`, `import_failed`, `started`, `retry`, `cancelled`, `limited`, `failed`, `finished` and `export`. Each `finished` covers a run until the queue drains, including wait time. Parameters include size buckets, input source, counts, duration and HTTP status. Never attach filenames, hashes, file data, raw errors or detection results.

### Video tool analytics

In GA4 filter by `/video-metadata-remover` and the events below. Compare users or sessions and exclude the `blankai_qa` session source. One session can include several files, edits or download clicks.

| Event | When counted |
| --- | --- |
| `video_ai_check_completed` | The automatic source check finishes on the original file, including inconclusive results. Copy checks are excluded. |
| `video_ai_details_open` | The user first expands the result explanation for that file. This measures interest in the explanation. |
| `video_gps_removed` | A verified copy removes only GPS and location tags. |
| `video_metadata_removed` | A verified copy removes only other metadata. |
| `video_gps_metadata_removed` | A verified copy removes both, including removal of an entire XMP packet containing location fields. |
| `video_download_click` | The user requests the verified copy. Saving to disk cannot be confirmed. |

Each verified cleanup emits exactly one removal event. Cleanup and download share `video_cleanup_scope` (`gps`, `metadata`, `gps_metadata`) and `video_selection` (`default` or `custom`, comparing the final selection with the initial defaults). Default selections can include GPS. Never send filenames, coordinates, metadata values or check results.

## Environment Variables

All environment variables are optional unless you are enabling a related integration.

- `VITE_ANALYTICS_ENDPOINT` Umami-compatible analytics endpoint
- `VITE_ANALYTICS_WEBSITE_ID` analytics website id
- `VITE_OAUTH_PORTAL_URL` auth portal URL used by some legacy UI paths
- `VITE_APP_ID` app identifier for external integrations
- `VITE_FRONTEND_FORGE_API_KEY` optional external API key
- `VITE_FRONTEND_FORGE_API_URL` optional external API base URL

## Project Structure

```text
client/
  public/              Static assets and Cloudflare redirects
  src/
    components/        Shared UI sections
    lib/               Image processing and metadata utilities
    pages/             Route-level pages
server/
  index.ts             Optional Express static server for Node hosting
extension/
  README.md            Browser extension build notes
wrangler.jsonc         Cloudflare Pages configuration
vite.config.ts         Main Vite config
```

## Key Routes

- `/` main metadata remover
- `/openai-image-checker` local preview and optional OpenAI verification
- `/video-metadata-remover` local video AI source check, GPS and metadata cleanup
- `/exif-viewer` metadata inspection tool
- `/image-diff` original vs processed comparison
- `/screenshot-redactor` local screenshot privacy redaction
- `/ai-generator-metadata` and `/platform-ai-labels` comparison hubs
- `/remove-metadata-from-*`, `/*-label`, `/heic-to-jpg` and similar landing pages (see `landingPages.ts`)
- `/blog` blog index
- `/privacy` privacy policy
- `/terms` terms of service

## Repository

This release is available as an open-source GitHub repository at the link above.

The extension build has its own notes in [`extension/README.md`](./extension/README.md).

## Video Metadata Remover

Select one MP4 or MOV. The browser reads container headers and supported QuickTime, XMP and AIGC tags. For embedded C2PA credentials it loads the self-hosted SDK and checks the active manifest locally up to 1 GB. Remote manifest and OCSP requests are disabled. Missing declarations do not prove human authorship.

Cleaning replaces selected metadata with equal-length empty space and clears selected timestamp fields. Media bytes, offsets and rotation stay intact. The copy is scanned again before download. Editing GPS alone may invalidate retained credentials. Keep the original. Fragmented files and unsupported metadata tracks are read-only. Private tags, tracks and data embedded in audio or video may still contain sensitive information.

## Screenshot Redactor

`pnpm dev`, `pnpm build` and `pnpm cf:build` prepare self-hosted OCR and vision assets.
The models load only when scanning; manual redaction works without them. All detection
and export run locally. Suggestions need user review and do not cover every kind of private information.

Run `node tests/privacyRedactor.browser.mjs` against a local dev server on port 4180,
or set `TEST_BASE_URL` for a built deployment. Set `FACE_FIXTURE` to a local portrait
fixture to also verify real face detection and Chinese model loading.
