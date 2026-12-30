import { z } from "zod";
import { imageType, maxImageBytes, retrySeconds } from "../../shared/openaiImage";

const signal = z.object({
  outcome: z.enum(["detected", "not_detected"]),
  model: z.string().nullish(),
  generated_at: z.string().nullish(),
});
const check = z.object({
  results: z.array(z.discriminatedUnion("type", [
    signal.extend({
      type: z.literal("c2pa"),
      validation_state: z.enum(["trusted", "valid", "invalid", "not_present"]),
      issuer: z.string().nullish(),
    }),
    signal.extend({ type: z.literal("synthid") }),
  ])).length(2),
});

function readReport(data: unknown) {
  const { results } = check.parse(data);
  const c2pa = results.find(r => r.type === "c2pa");
  const synthid = results.find(r => r.type === "synthid");
  if (!c2pa || !synthid) throw new Error("Incomplete image check");
  if (c2pa.outcome === "detected" && !["valid", "trusted"].includes(c2pa.validation_state)) {
    throw new Error("Inconsistent credential status");
  }
  return { c2pa, synthid };
}

export type ImageReport = ReturnType<typeof readReport>;

const headers = { "Cache-Control": "no-store" };
function failure(status: number) {
  return new Response(null, { status, headers });
}

function limited(seconds: number) {
  return new Response(null, { status: 429, headers: { ...headers, "Retry-After": String(seconds) } });
}

interface Env {
  OPENAI_API_KEY?: string;
  IMAGE_CHECK_LIMITER?: { fetch(request: Request): Promise<Response> };
}

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  if (request.method !== "POST") return failure(405);
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== url.origin) return failure(403);
  if (!env.OPENAI_API_KEY) return failure(503);
  // Cloudflare supplies request.cf on the edge. Local Wrangler has no production service binding.
  const edge = "cf" in request && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (edge || env.IMAGE_CHECK_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP");
    if (!ip || !env.IMAGE_CHECK_LIMITER) return failure(503);
    const limit = await env.IMAGE_CHECK_LIMITER.fetch(
      new Request("https://limiter.internal/", { method: "POST", body: ip }),
    ).catch(() => null);
    if (limit?.status === 429) return limited(60);
    if (limit?.status !== 204) return failure(503);
  }

  if (!request.body) return failure(400);
  if (Number(request.headers.get("Content-Length")) > maxImageBytes) return failure(413);

  try {
    // A streamed request can arrive without Content-Length.
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxImageBytes) {
        await reader.cancel();
        return failure(413);
      }
      chunks.push(value);
    }
    const image = new Blob(chunks, { type: request.headers.get("Content-Type") ?? "" });
    const type = imageType(new Uint8Array(await image.slice(0, 12).arrayBuffer()));
    if (!type || type !== image.type) return failure(415);

    // Preserve the signed bytes but keep the user's filename and headers local.
    const body = new FormData();
    body.set("file", image, "image." + type.slice(6));
    const upstream = await fetch("https://api.openai.com/v1/content_provenance_checks", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.OPENAI_API_KEY },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });
    if (upstream.status === 429) return limited(retrySeconds(upstream.headers.get("Retry-After")));
    if (!upstream.ok) return failure(upstream.status === 400 ? 400 : 502);
    return Response.json(readReport(await upstream.json()), { headers });
  } catch {
    return failure(502);
  }
}
