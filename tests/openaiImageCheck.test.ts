import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "../functions/api/openai-image-check";

const origin = "https://blankai.app";
const png = readFileSync("client/public/examples/png-metadata-demo.png");
const env = { OPENAI_API_KEY: "test-only" };
const c2pa = { type: "c2pa", outcome: "detected", validation_state: "trusted", issuer: "OpenAI OpCo, LLC", model: "gpt-image", generated_at: "2026-07-27T18:34:12Z" };
const synthid = { type: "synthid", outcome: "not_detected", model: null, generated_at: null };
function request(headers = {}, body = png) {
  return new Request(origin + "/api/openai-image-check", {
    method: "POST", body,
    headers: { origin, "Content-Type": "image/png", "Content-Length": String(body.length), ...headers },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI image verification", () => {
  it("sends original bytes as one multipart file and only returns provenance fields", async () => {
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.openai.com/v1/content_provenance_checks");
      expect(init.method).toBe("POST");
      expect(init.redirect).toBe("manual");
      expect(new Headers(init.headers).get("Authorization")).toBe("Bearer test-only");
      const form = init.body as FormData;
      expect([...form.keys()]).toEqual(["file"]);
      const file = form.get("file") as File;
      expect(file.type).toBe("image/png");
      expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
      return Response.json({ results: [synthid, { ...c2pa, extra: "private" }], extra: "private" });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await onRequest({ request: request(), env });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ c2pa, synthid });
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("limits requests before forwarding any file or credentials", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const limit = vi.fn(async (check: Request) => {
      expect(check.headers.has("Authorization")).toBe(false);
      expect(await check.text()).toBe("192.0.2.5");
      return new Response(null, { status: 429 });
    });
    const response = await onRequest({
      request: request({ "CF-Connecting-IP": "192.0.2.5", "X-Forwarded-For": "203.0.113.1" }),
      env: { ...env, IMAGE_CHECK_LIMITER: { fetch: limit } },
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(limit).toHaveBeenCalledTimes(1);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("fails closed if the production limiter is missing or unreachable", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const edge = Object.assign(request({ "CF-Connecting-IP": "192.0.2.5" }), { cf: {} });
    expect((await onRequest({ request: edge, env })).status).toBe(503);
    const unavailable = { fetch: async () => { throw new Error("offline"); } };
    expect((await onRequest({ request: edge, env: { ...env, IMAGE_CHECK_LIMITER: unavailable } })).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects missing credentials, foreign origins and invalid uploads without contacting OpenAI", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await onRequest({ request: request(), env: {} })).status).toBe(503);
    expect((await onRequest({ request: new Request(origin), env })).status).toBe(405);
    expect((await onRequest({ request: request({ origin: "https://example.com" }), env })).status).toBe(403);
    expect((await onRequest({ request: request({ "Content-Length": "10485761" }), env })).status).toBe(413);
    expect((await onRequest({ request: request({ "Content-Type": "image/jpeg" }), env })).status).toBe(415);
    expect((await onRequest({ request: request({}, Buffer.from("fake image")), env })).status).toBe(415);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("accepts a streamed image and enforces the size limit even without Content-Length", async () => {
    const upstream = vi.fn(async () => Response.json({ results: [c2pa, synthid] }));
    vi.stubGlobal("fetch", upstream);
    const small = request();
    small.headers.delete("Content-Length");
    expect((await onRequest({ request: small, env })).status).toBe(200);
    const large = request({}, Buffer.alloc(10485761));
    large.headers.delete("Content-Length");
    expect((await onRequest({ request: large, env })).status).toBe(413);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("honors the provider retry delay without forwarding its message or private headers", async () => {
    vi.stubGlobal("fetch", async () => new Response("private", {
      status: 429, headers: { "Retry-After": "87", "X-Request-Id": "private" },
    }));
    const response = await onRequest({ request: request(), env });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("87");
    expect(response.headers.has("X-Request-Id")).toBe(false);
    expect(await response.text()).toBe("");
  });

  it.each([302, 400, 401, 429, 500])("does not expose upstream error details for %s", async status => {
    vi.stubGlobal("fetch", async () => new Response("private", { status }));
    const response = await onRequest({ request: request(), env });
    expect(response.status).toBe([400, 429].includes(status) ? status : 502);
    expect(await response.text()).not.toContain("private");
  });

  it.each([
    ["image/jpeg", Buffer.from([255, 216, 255, 224])],
    ["image/webp", Buffer.from("RIFF1234WEBP")],
    ["image/gif", Buffer.from("GIF89a")],
  ] as const)("passes the detected %s type to the file part", async (type, bytes) => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const file = (init.body as FormData).get("file") as File;
      expect(file.type).toBe(type);
      return Response.json({ results: [{ ...c2pa, outcome: "not_detected", validation_state: "not_present" }, synthid] });
    });
    const response = await onRequest({ request: request({ "Content-Type": type }, bytes), env });
    expect(response.status).toBe(200);
  });

  it.each([
    { results: [synthid] },
    { results: [c2pa, c2pa] },
    { results: [{ ...c2pa, validation_state: "invalid" }, synthid] },
    { results: [c2pa, { ...synthid, outcome: "unknown" }] },
  ])("rejects incomplete or inconsistent results %#", async payload => {
    vi.stubGlobal("fetch", async () => Response.json(payload));
    expect((await onRequest({ request: request(), env })).status).toBe(502);
  });
});
