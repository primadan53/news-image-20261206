// news-image-20261206 — reproduces the bundled front-page image.
// Node 22, built-in modules only, no network. It copies entry.png
// (same directory as this file) to $MAKEFUN_OUTPUT_DIR/entry.png
// after gating the source on size, format and dimensions, then
// verifies the copy byte-for-byte.

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const MAX_BYTES = 1_048_576;
const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8]);

type Size = { width: number; height: number };

function pngSize(buf: Buffer): Size | null {
  if (buf.length < 24) return null;
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) return null;
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegSize(buf: Buffer): Size | null {
  if (buf.length < 4) return null;
  if (!buf.subarray(0, 2).equals(JPEG_MAGIC)) return null;
  let at = 2;
  while (at + 9 <= buf.length) {
    if (buf[at] !== 0xff) return null;
    const marker = buf[at + 1];
    // Standalone markers carry no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const segLen = buf.readUInt16BE(at + 2);
    if (segLen < 2 || at + 2 + segLen > buf.length) return null;
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) };
    }
    at += 2 + segLen;
  }
  return null;
}

function imageInfo(buf: Buffer): (Size & { format: string }) | null {
  const png = pngSize(buf);
  if (png) return { ...png, format: "PNG" };
  const jpeg = jpegSize(buf);
  if (jpeg) return { ...jpeg, format: "JPEG" };
  return null;
}

async function copyAndCheck(source: string, target: string): Promise<number> {
  const data = await readFile(source);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, data);
  const written = await readFile(target);
  if (!written.equals(data)) {
    throw new Error(`byte verification failed: ${target} differs from ${source}`);
  }
  return data.length;
}

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = join(here, "entry.png");
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const target = join(outDir, "entry.png");

  let info;
  try {
    info = await stat(source);
  } catch {
    fail(`source not found: ${source}`);
  }
  if (info.size > MAX_BYTES) {
    fail(`source is ${info.size} bytes, over the 1 MiB limit`);
  }

  const data = await readFile(source);
  const dims = imageInfo(data);
  if (!dims) {
    fail("source is not a readable PNG or JPEG image");
  }
  if (dims.width !== EXPECTED_WIDTH || dims.height !== EXPECTED_HEIGHT) {
    fail(`expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}, got ${dims.width}x${dims.height}`);
  }

  const bytes = await copyAndCheck(source, target);
  console.log(`ok: entry.png ${bytes} bytes ${dims.width}x${dims.height} (${dims.format}) -> ${target}`);
}

main().catch((err: unknown) => {
  fail(err instanceof Error ? err.message : String(err));
});
