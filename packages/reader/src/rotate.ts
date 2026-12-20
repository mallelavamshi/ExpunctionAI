/**
 * Turn a scanned page's PNG upright, in plain TypeScript so it runs on Workers too.
 * Supports non-interlaced 8-bit PNGs (the grayscale scans mupdf renders, plus RGB/RGBA).
 */
import type { Rotation } from "./types.ts";

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32(bytes: Uint8Array, at: number): number {
  return ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
}

function putU32(out: Uint8Array, at: number, value: number) {
  out[at] = (value >>> 24) & 0xff;
  out[at + 1] = (value >>> 16) & 0xff;
  out[at + 2] = (value >>> 8) & 0xff;
  out[at + 3] = value & 0xff;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  putU32(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  putU32(out, 8 + data.length, crc32(crcInput));
  return out;
}

async function pipeBytes(data: Uint8Array, make: () => TransformStream<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const stream = make();
  const writer = stream.writable.getWriter();
  const writing = writer.write(data).then(() => writer.close());
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  await writing;
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const inflate = (data: Uint8Array) => pipeBytes(data, () => new DecompressionStream("deflate") as unknown as TransformStream<Uint8Array, Uint8Array>);
const deflate = (data: Uint8Array) => pipeBytes(data, () => new CompressionStream("deflate") as unknown as TransformStream<Uint8Array, Uint8Array>);

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw: Uint8Array, width: number, height: number, bpp: number): Uint8Array {
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  let at = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[at++]!;
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[at++]!;
      const left = x >= bpp ? out[row + x - bpp]! : 0;
      const up = y > 0 ? out[prev + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? out[prev + x - bpp]! : 0;
      let recon: number;
      switch (filter) {
        case 0:
          recon = value;
          break;
        case 1:
          recon = value + left;
          break;
        case 2:
          recon = value + up;
          break;
        case 3:
          recon = value + ((left + up) >> 1);
          break;
        case 4:
          recon = value + paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`unsupported PNG filter ${filter}`);
      }
      out[row + x] = recon & 0xff;
    }
  }
  return out;
}

/** Turn the PNG clockwise by `degrees` (0, 90, 180 or 270). Returns the input if it can't decode it. */
export async function rotatePng(png: Uint8Array, degrees: Rotation): Promise<Uint8Array> {
  if (degrees === 0) return png;
  try {
    for (let i = 0; i < SIGNATURE.length; i++) if (png[i] !== SIGNATURE[i]) return png;
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    let palette: Uint8Array | null = null;
    const idat: Uint8Array[] = [];
    let at = 8;
    while (at + 8 <= png.length) {
      const len = view.getUint32(at);
      const type = String.fromCharCode(png[at + 4]!, png[at + 5]!, png[at + 6]!, png[at + 7]!);
      const data = png.subarray(at + 8, at + 8 + len);
      if (type === "IHDR") {
        width = view.getUint32(at + 8);
        height = view.getUint32(at + 12);
        bitDepth = data[8]!;
        colorType = data[9]!;
        interlace = data[12]!;
      } else if (type === "PLTE") palette = data;
      else if (type === "IDAT") idat.push(data);
      else if (type === "IEND") break;
      at += 12 + len;
    }
    const bpp = CHANNELS[colorType];
    if (!bpp || bitDepth !== 8 || interlace !== 0 || !width || !height) return png;
    let total = 0;
    for (const part of idat) total += part.length;
    const compressed = new Uint8Array(total);
    let offset = 0;
    for (const part of idat) {
      compressed.set(part, offset);
      offset += part.length;
    }
    const raw = await inflate(compressed);
    const pixels = unfilter(raw, width, height, bpp);
    const swap = degrees === 90 || degrees === 270;
    const outW = swap ? height : width;
    const outH = swap ? width : height;
    const rotated = new Uint8Array(outW * outH * bpp);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let nx: number;
        let ny: number;
        if (degrees === 90) {
          nx = height - 1 - y;
          ny = x;
        } else if (degrees === 180) {
          nx = width - 1 - x;
          ny = height - 1 - y;
        } else {
          nx = y;
          ny = width - 1 - x;
        }
        const src = (y * width + x) * bpp;
        const dst = (ny * outW + nx) * bpp;
        for (let c = 0; c < bpp; c++) rotated[dst + c] = pixels[src + c]!;
      }
    }
    const stride = outW * bpp;
    const filtered = new Uint8Array((stride + 1) * outH);
    for (let y = 0; y < outH; y++) {
      filtered[y * (stride + 1)] = 0;
      filtered.set(rotated.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
    }
    const ihdr = new Uint8Array(13);
    putU32(ihdr, 0, outW);
    putU32(ihdr, 4, outH);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    const chunks = [new Uint8Array(SIGNATURE), chunk("IHDR", ihdr), ...(palette ? [chunk("PLTE", palette)] : []), chunk("IDAT", await deflate(filtered)), chunk("IEND", new Uint8Array(0))];
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let outAt = 0;
    for (const c of chunks) {
      out.set(c, outAt);
      outAt += c.length;
    }
    return out;
  } catch {
    return png;
  }
}
