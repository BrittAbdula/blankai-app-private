export const imageCheckPath = "/api/openai-image-check";
export const maxImageBytes = 10 * 1024 * 1024;
// Matches the private Cloudflare Worker. Client pacing only avoids needless retries.
export const checksPerMinute = 5;

export function retrySeconds(header: string | null) {
  if (header && /^\d+$/.test(header)) return Math.max(1, Number(header));
  const date = Date.parse(header ?? "");
  return Number.isFinite(date) ? Math.max(1, Math.ceil((date - Date.now()) / 1000)) : 60;
}

export function imageType(bytes: Uint8Array) {
  const header = String.fromCharCode(...Array.from(bytes.subarray(0, 12)));
  if (header.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (header.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (header.startsWith("RIFF") && header.slice(8) === "WEBP") return "image/webp";
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif";
  return null;
}
