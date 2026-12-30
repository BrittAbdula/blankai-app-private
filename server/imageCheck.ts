import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { onRequest } from "../functions/api/openai-image-check";

// Use the same Pages Function in Vite and the optional Node server.
export async function imageCheck(req: IncomingMessage, res: ServerResponse) {
  const init: RequestInit & { duplex: "half" } = {
    method: req.method,
    headers: req.headers as HeadersInit,
    body: req.method === "POST" ? Readable.toWeb(req) as ReadableStream : undefined,
    duplex: "half",
  };
  const protocol = "encrypted" in req.socket && req.socket.encrypted ? "https" : "http";
  try {
    const request = new Request(protocol + "://" + req.headers.host, init);
    const response = await onRequest({ request, env: { OPENAI_API_KEY: process.env.OPENAI_API_KEY } });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  } catch {
    res.writeHead(400).end();
  }
}
