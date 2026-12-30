import { Context, Reader, createC2pa, type ManifestStore } from "@contentauth/c2pa-web";
import wasmSrc from "@contentauth/c2pa-web/resources/c2pa.wasm?url";
import { sourceCode } from "./sourceDeclarations";

export function credentialDetails(store: ManifestStore) {
  const active = store.active_manifest && store.manifests?.[store.active_manifest];
  if (!active || !store.validation_state) throw new Error("Missing active manifest");
  const sources: string[] = [];
  for (const { label, data } of active.assertions ?? []) {
    if (!/^c2pa\.actions(?:\.v2)?(?:__\d+)?$/.test(label)) continue;
    const actions = (data as { actions?: unknown })?.actions;
    if (!Array.isArray(actions)) continue;
    for (const action of actions) {
      if (typeof action?.digitalSourceType !== "string") continue;
      const code = sourceCode(action.digitalSourceType);
      sources.push(code === "trainedAlgorithmicMedia" && action.action === "c2pa.edited" ? "generativeEdit" : code);
    }
  }
  return {
    state: store.validation_state,
    signer: active.signature_info?.common_name || active.signature_info?.issuer,
    tool: active.claim_generator_info?.[0]?.name,
    sources,
  };
}

export type VideoCredential = ReturnType<typeof credentialDetails> | { state: "unreadable" | "large" };

export async function checkCredential(file: Blob, format: "mp4" | "mov"): Promise<VideoCredential> {
  if (file.size > 1_000_000_000) return { state: "large" };
  const sdk = await createC2pa({ wasmSrc });
  try {
    // A file can contain an external manifest URL. Never follow it or contact a certificate server.
    const context = new Context({ verify: { remoteManifestFetch: false, ocspFetch: false, verifyTrust: true } });
    const reader = await Reader.fromBlob(sdk, format === "mov" ? "video/quicktime" : "video/mp4", file, context);
    if (!reader) return { state: "unreadable" };
    try {
      return credentialDetails(await reader.manifestStore());
    } finally {
      await reader.free();
    }
  } finally {
    sdk.dispose();
  }
}
