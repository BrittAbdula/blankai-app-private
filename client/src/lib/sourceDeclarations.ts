import { decode } from "cborg";
import { SaxesParser } from "saxes";

const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const IPTC = "http://iptc.org/std/Iptc4xmpExt/2008-02-29/";
const XMP = "http://ns.adobe.com/xap/1.0/";

export function sourceCode(value: string) {
  return value.trim().replace(/^https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\//, "");
}

// Only direct properties of an RDF description count. Ignore comments, captions,
// history nested in other properties and lookalike prefixes from other namespaces.
export function readXmp(text: string) {
  const sources: string[] = [];
  const tools: string[] = [];
  const parser = new SaxesParser({ xmlns: true });
  const stack: string[] = [];
  let field: string[] | undefined;
  let value = "";
  let aigc = false;
  let location = false;
  function target(uri: string, local: string) {
    if (/^GPS|^Location(?:Created|Shown)?$/.test(local)) location = true;
    if (uri === IPTC && local === "DigitalSourceType") return sources;
    if (uri === XMP && local === "CreatorTool") return tools;
    if (uri === "http://ns.adobe.com/photoshop/1.0/" && local === "Credit") return tools;
    if (local === "AIGC" && /tc260/i.test(uri)) aigc = true;
  }
  parser.on("opentag", tag => {
    const name = tag.uri === RDF ? tag.local : "";
    field = undefined;
    if (name === "Description" && stack.at(-1) === "RDF") {
      for (const attr of Object.values(tag.attributes)) {
        target(attr.uri, attr.local)?.push(attr.value);
      }
    } else if (stack.at(-1) === "Description" && stack.at(-2) === "RDF") {
      field = target(tag.uri, tag.local);
      value = Object.values(tag.attributes).find(a => a.uri === RDF && a.local === "resource")?.value ?? "";
    }
    stack.push(name);
  });
  parser.on("text", str => { if (field) value += str; });
  parser.on("cdata", str => { if (field) value += str; });
  parser.on("closetag", () => {
    if (field && value.trim()) field.push(value.trim());
    field = undefined;
    stack.pop();
  });
  parser.write(text.replace(/\0+$/, "")).close();
  return { sources, tools, aigc, location };
}

const decoder = new TextDecoder();

// Only walk direct children at each known level. Neither arbitrary CBOR fields
// nor assertions in earlier ingredient manifests describe the current image.
function* boxes(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let count = 0;
  for (let pos = 0; pos < bytes.length;) {
    if (++count > 4096) throw new Error("Too many boxes");
    const size = view.getUint32(pos);
    if (size < 8 || size > bytes.length - pos) throw new Error("Invalid box length");
    const type = decoder.decode(bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + size);
    pos += size;
    yield { type, data };
  }
}

function* groups(bytes: Uint8Array) {
  for (const box of Array.from(boxes(bytes))) {
    if (box.type !== "jumb") continue;
    const desc = boxes(box.data).next().value;
    if (!desc || desc.type !== "jumd" || !(desc.data[16] & 2)) continue;
    const end = desc.data.indexOf(0, 17);
    if (end < 0) continue;
    yield {
      kind: decoder.decode(desc.data.subarray(0, 4)),
      label: decoder.decode(desc.data.subarray(17, end)),
      content: box.data.subarray(8 + desc.data.length),
    };
  }
}

function readCbor(bytes: Uint8Array) {
  for (const { type, data } of Array.from(boxes(bytes))) {
    if (type !== "cbor") continue;
    if (data.length > 1_000_000) throw new Error("Oversized assertion");
    // CBOR tag 0 wraps timestamps in c2pa.actions.
    return decode(data, { tags: [v => v], useMaps: true, rejectDuplicateMapKeys: true });
  }
}

// Read declarations only. No signature checks or requests for external resources.
export function readActionSources(store: Uint8Array): string[] {
  let current;
  for (const group of Array.from(groups(store.subarray(8)))) {
    if (group.kind === "c2ma" || group.kind === "c2um") current = group;
  }
  if (!current) return [];
  let assertions, references;
  for (const group of Array.from(groups(current.content))) {
    if (group.kind === "c2as" && group.label === "c2pa.assertions") assertions = group.content;
    if (group.kind === "c2cl" && /^c2pa\.claim(?:\.v2)?$/.test(group.label)) {
      const claim = readCbor(group.content);
      references = claim?.get("created_assertions") ?? claim?.get("assertions");
    }
  }
  if (!assertions || !Array.isArray(references)) return [];
  const urls = new Set(references.map(ref => ref.get("url")));
  const sources: string[] = [];
  for (const group of Array.from(groups(assertions))) {
    if (!/^c2pa\.actions(?:\.v2)?(?:__\d+)?$/.test(group.label)) continue;
    if (!urls.has("self#jumbf=c2pa.assertions/" + group.label) &&
        !urls.has(`self#jumbf=/c2pa/${current.label}/c2pa.assertions/${group.label}`)) continue;
    const actions = readCbor(group.content)?.get("actions");
    if (!Array.isArray(actions)) continue;
    for (const action of actions) {
      const source = action.get("digitalSourceType");
      if (typeof source === "string") sources.push(source);
    }
  }
  return sources;
}
