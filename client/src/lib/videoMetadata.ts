import { readXmp, sourceCode } from "./sourceDeclarations";

export const videoTags = {
  location: "GPS & location",
  device: "Camera & device",
  date: "Recording & modification dates",
  software: "Software & encoder tags",
  description: "Title, author & descriptions",
  aigc: "AIGC labels",
  xmp: "XMP packet",
  c2pa: "C2PA Content Credentials",
};
export type VideoTag = keyof typeof videoTags;
type Field = { key: VideoTag; start: number; end: number; value?: string; timestamps?: boolean };
type Box = { type: string; start: number; data: number; end: number };

export interface VideoScan {
  format: "mov" | "mp4";
  fields: Field[];
  sources: string[];
  xmpLocation: boolean;
  notes: string[];
  readOnly?: string;
}

const utf8 = new TextDecoder();
const fourCC = (v: DataView, i: number) =>
  String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3));
const invalid = "Could not read this video. Choose a complete MP4 or MOV file.";

function tag(name: string): VideoTag | undefined {
  const key = name.toLowerCase().replace(/^com\.apple\.quicktime\./, "");
  if (/^(©xyz|loci|location(?:[.-].*)?|gpscoordinates|gpslatitude|gpslongitude)$/.test(key)) return "location";
  if (/^(©mak|©mod|©sno|make|model|serialnumber|camera\.identifier|camera\.lens_model)$/.test(key)) return "device";
  if (/^(©day|date|creationdate|creation_time|year|cday)$/.test(key)) return "date";
  if (/^(©swr|©too|©enc|software|encoder|encoded_by|writing_application)$/.test(key)) return "software";
  if (/^(©nam|©aut|©art|©alb|©cmt|©des|©inf|aart|desc|ldes|titl|auth|dscp|title|author|artist|album|comment|description|displayname|keywords)$/.test(key)) return "description";
  if (key === "aigc") return "aigc";
}

// Read only box headers and the specific metadata ranges we understand.
// All offsets are absolute so a large mdat never needs to enter JS memory.
export async function scanVideo(file: Blob): Promise<VideoScan> {
  const scan: VideoScan = { format: "mp4", fields: [], sources: [], xmpLocation: false, notes: [] };
  const notes = new Set<string>();
  let count = 0, bytesRead = 0, movies = 0;
  let brand = "", video = false, media = false;

  async function read(start: number, size: number, end: number) {
    if (size < 0 || size > end - start) throw new Error(invalid);
    bytesRead += size;
    if (bytesRead > 16 * 1024 * 1024) throw new Error("This video has too much metadata to inspect safely.");
    const data = await file.slice(start, start + size).arrayBuffer();
    if (data.byteLength !== size) throw new Error(invalid);
    return new DataView(data);
  }

  async function* boxes(start: number, limit: number): AsyncGenerator<Box> {
    while (start < limit) {
      if (++count > 8192) throw new Error("This video has too many metadata entries.");
      const header = await read(start, 8, limit);
      const type = fourCC(header, 4);
      let size = header.getUint32(0), data = start + 8;
      if (size === 1) {
        size = Number((await read(data, 8, limit)).getBigUint64(0));
        data += 8;
      } else if (!size) size = limit - start;
      if (size < data - start || size > limit - start) throw new Error(invalid);
      const end = start + size;
      yield { type, start, data, end };
      start = end;
    }
  }

  function add(box: Box, key: VideoTag, value?: string) {
    scan.fields.push({ key, start: box.start, end: box.end, value: value?.trim().slice(0, 100) });
  }

  async function xmp(box: Box, offset: number) {
    add(box, "xmp");
    if (box.end - offset <= 2 * 1024 * 1024) {
      const raw = await read(offset, box.end - offset, box.end);
      try {
        const info = readXmp(utf8.decode(raw.buffer));
        scan.sources.push(...info.sources.map(sourceCode));
        if (info.aigc) scan.sources.push("AIGC");
        scan.xmpLocation ||= info.location;
        return;
      } catch { /* The packet can still be removed as a unit. */ }
    }
    notes.add("Could not inspect all XMP fields. This packet may contain location or AI information.");
  }

  async function uuid(box: Box) {
    const id = await read(box.data, 16, box.end);
    const hex = Array.from(new Uint8Array(id.buffer), b => b.toString(16).padStart(2, "0")).join("");
    if (hex === "d8fec3d61b0e483c92975828877ec481") add(box, "c2pa");
    else if (hex === "be7acfcb97a942e89c71999491e3afac") await xmp(box, box.data + 16);
    else notes.add("Unrecognized private UUID data will be preserved.");
  }

  async function metadata(box: Box) {
    const keys = [""];
    // ISO meta is a FullBox. QuickTime also allows children without the four flag bytes.
    const prefix = (await read(box.data, 4, box.end)).getUint32(0) === 0 ? 4 : 0;
    const lists: Box[] = [];
    for await (const child of boxes(box.data + prefix, box.end)) {
      if (child.type === "keys") {
        const n = (await read(child.data, 8, child.end)).getUint32(4);
        for await (const key of boxes(child.data + 8, child.end)) {
          const raw = await read(key.data, Math.min(256, key.end - key.data), key.end);
          keys.push(key.type === "mdta" ? utf8.decode(raw.buffer) : "");
        }
        if (n !== keys.length - 1) throw new Error(invalid);
      } else if (child.type === "ilst") lists.push(child);
      else if (child.type === "uuid") await uuid(child);
      else if (child.type === "XMP_") await xmp(child, child.data);
    }
    for (const list of lists) {
      for await (const item of boxes(list.data, list.end)) {
        if (item.type === "free") continue;
        const index = (await read(item.start + 4, 4, item.end)).getUint32(0);
        const name = keys[index] ?? item.type;
        if (["major_brand", "minor_version", "compatible_brands"].includes(name)) continue;
        const key = tag(name);
        if (!key) {
          notes.add("Some other QuickTime tags are outside this check and will be kept.");
          continue;
        }
        let value;
        for await (const part of boxes(item.data, item.end)) {
          if (part.type !== "data") continue;
          const header = await read(part.data, 8, part.end);
          if (header.getUint32(0) === 1) {
            const raw = await read(part.data + 8, Math.min(part.end - part.data - 8, 200), part.end);
            value = utf8.decode(raw.buffer).replace(/\0/g, "");
          }
        }
        add(item, key, value);
      }
    }
  }

  async function walk(parent: string, start: number, end: number) {
    for await (const b of boxes(start, end)) {
      const { type, data } = b;
      if (type === "uuid") await uuid(b);
      else if (type === "XMP_") await xmp(b, data);
      else if (type === "meta") await metadata(b);
      else if (type === "moof" || type === "mvex") {
        scan.readOnly = "Fragmented video can be inspected, but cleaning is unavailable.";
      } else if (type === "gps " || type === "gdat") {
        scan.readOnly = "This video may contain a GPS track. Track data cannot be cleaned here.";
      } else if (parent === "root" && type === "ftyp") {
        if (brand) throw new Error(invalid);
        brand = fourCC(await read(data, 8, b.end), 0);
        if (brand === "qt  ") scan.format = "mov";
        else if (!/^(isom|iso[2-9]|mp4[12v]|avc1|M4V |MSNV|XAVC|dash|F4V )$/.test(brand)) throw new Error(invalid);
      } else if (parent === "root" && type === "mdat") {
        media ||= b.end > data;
      } else if (parent === "root" && type === "moov") {
        movies++;
        await walk(type, data, b.end);
      } else if ((parent === "moov" && type === "trak") || (parent === "trak" && type === "mdia") ||
                 ((parent === "moov" || parent === "trak") && type === "udta")) {
        await walk(type, data, b.end);
      } else if (parent === "mdia" && type === "hdlr") {
        const handler = fourCC(await read(data, 12, b.end), 8);
        if (handler === "vide") video = true;
        else if (!["soun", "text", "sbtl", "subt", "clcp", "tmcd"].includes(handler)) {
          scan.readOnly = "An extra track may carry timed metadata, including GPS. Cleaning is unavailable for this file.";
        }
      } else if ((parent === "moov" && type === "mvhd") || (parent === "trak" && type === "tkhd") ||
                 (parent === "mdia" && type === "mdhd")) {
        const version = (await read(data, 4, b.end)).getUint8(0);
        if (version > 1) throw new Error(invalid);
        const size = version ? 16 : 8;
        const times = await read(data + 4, size, b.end);
        if (new Uint8Array(times.buffer).some(Boolean)) {
          const created = version ? Number(times.getBigUint64(0)) : times.getUint32(0);
          // Movie headers count seconds since 1904, independently of playback duration.
          const date = new Date(Date.UTC(1904, 0, 1) + created * 1000);
          const value = created && Number.isFinite(date.getTime()) ? date.toISOString().replace(".000Z", "Z") : undefined;
          scan.fields.push({ key: "date", start: data + 4, end: data + 4 + size, timestamps: true, value });
        }
      } else if (parent === "udta") {
        const key = tag(type);
        if (key) {
          let value;
          if (type === "loci") {
            const raw = await read(data, Math.min(b.end - data, 512), b.end);
            // 3GPP location: terminated place name, role, signed 16.16 longitude / latitude.
            const nameEnd = new Uint8Array(raw.buffer).indexOf(0, 6);
            if (nameEnd >= 6 && nameEnd + 10 <= raw.byteLength) {
              const lon = raw.getInt32(nameEnd + 2) / 65536;
              const lat = raw.getInt32(nameEnd + 6) / 65536;
              if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) value = lat.toFixed(5) + ", " + lon.toFixed(5);
            }
          } else if (type.startsWith("©") && b.end - data > 4) {
            const raw = await read(data, Math.min(b.end - data, 204), b.end);
            const offset = raw.getUint16(0) <= b.end - data - 4 ? 4 : 0;
            value = utf8.decode(new Uint8Array(raw.buffer, offset)).replace(/\0/g, "");
          }
          add(b, key, value);
        } else if (type !== "free") notes.add("Other user data will be kept. It may contain private information.");
      }
    }
  }

  await walk("root", 0, file.size);
  if (!brand || movies !== 1 || !media || !video) throw new Error(invalid);
  if (scan.fields.some(f => f.key === "aigc")) scan.sources.push("AIGC");
  scan.notes = Array.from(notes);
  return scan;
}

export async function cleanVideo(file: Blob, before: VideoScan, remove: VideoTag[]) {
  if (before.readOnly) throw new Error(before.readOnly);
  const selected = before.fields.filter(f => remove.includes(f.key)).sort((a, b) => a.start - b.start);
  if (!selected.length) throw new Error("Select metadata to remove first.");
  const parts: BlobPart[] = [];
  let offset = 0, total = 0;
  for (const field of selected) {
    const size = field.end - field.start;
    total += size;
    if (total > 64 * 1024 * 1024) throw new Error("Selected metadata is too large to replace safely.");
    // Equal-length, zero-filled free boxes preserve chunk offsets. Dates are
    // fixed-width integers inside playback headers, not removable boxes.
    const blank = new Uint8Array(size);
    if (!field.timestamps) {
      new DataView(blank.buffer).setUint32(0, size);
      blank.set([0x66, 0x72, 0x65, 0x65], 4);
    }
    parts.push(file.slice(offset, field.start), blank);
    offset = field.end;
  }
  parts.push(file.slice(offset));
  const copy = new Blob(parts, { type: before.format === "mov" ? "video/quicktime" : "video/mp4" });
  const scan = await scanVideo(copy);
  const kept = before.fields.filter(f => !remove.includes(f.key));
  if (copy.size !== file.size || scan.readOnly || scan.fields.length !== kept.length ||
      scan.fields.some((f, i) => f.key !== kept[i].key || f.start !== kept[i].start || f.end !== kept[i].end)) {
    throw new Error("The copy did not pass its metadata check. Your original is unchanged.");
  }
  return { file: copy, scan };
}
