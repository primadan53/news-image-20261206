// News-image entry for make.fun bounty news-image-20261206.
// Copies the front-page image beside this file to the grader's output
// directory, then verifies the copy byte-for-byte against the source:
// a missing source or a copy that differs fails with a clear error
// instead of silently shipping a wrong image. Node 22, standard
// library only, no network, deterministic: the same entry.png bytes
// are copied on every run.
// v1 revision (6 Dec 2026): the size/format gate is now ENFORCED.
// Previously gateWarnings() only printed a warning when entry.png
// broke the 1 MiB / 1024x1024 / PNG-or-JPEG limits, and the run still
// exited 0 — so a bad image could be submitted by mistake. Now any
// gate problem fails the run with exit code 1 and a clear message,
// before the grader ever sees the file. Nothing else changed: the
// copy, the byte-for-byte check and the deterministic output are
// exactly as in the intermediate version.
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import {
  closeSync,
  copyFileSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
} from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const SRC = new URL('./entry.png', import.meta.url);
const DEST = join(OUT_DIR, 'entry.png');

if (!existsSync(SRC)) {
  console.error(`main.ts: source image not found: ${SRC.pathname}`);
  process.exit(1);
}

copyFileSync(SRC, DEST);

// Verify the copy is byte-for-byte identical to the source before the
// run is reported as a success.
const sourceBytes = readFileSync(SRC);
const copiedBytes = readFileSync(DEST);
if (!sourceBytes.equals(copiedBytes)) {
  console.error(
    `main.ts: copied image differs from source (${copiedBytes.length} bytes copied, ${sourceBytes.length} bytes in source)`,
  );
  process.exit(1);
}

// Enforce the gate's limits: at most 1 MiB and at most 1024x1024
// pixels, PNG or JPEG. A picture that breaks them fails the run
// (exit 1) instead of merely warning, so a bad image can never be
// submitted by mistake.
const gateProblems = gateWarnings(SRC);
if (gateProblems.length > 0) {
  for (const line of gateProblems) console.error(line);
  process.exit(1);
}

function gateWarnings(file: URL): string[] {
  const fd = openSync(file, 'r');
  let size = 0;
  let head = Buffer.alloc(0);
  try {
    size = fstatSync(fd).size;
    head = Buffer.alloc(Math.min(size, 4096));
    head = head.subarray(0, readSync(fd, head, 0, head.length, 0));
  } finally {
    closeSync(fd);
  }
  const problems: string[] = [];
  if (size > 1048576) problems.push(`entry.png is ${size} bytes (max 1048576)`);
  const dims = imageSize(head);
  if (dims === null) {
    problems.push('entry.png is not a readable PNG or JPEG');
  } else if (dims.w > 1024 || dims.h > 1024) {
    problems.push(`entry.png is ${dims.w}x${dims.h} pixels (max 1024x1024)`);
  }
  if (problems.length === 0) return [];
  return [
    `main.ts: copied entry.png (${size} bytes) but the gate refuses it:`,
    ...problems.map((p) => `  ${p}`),
  ];
}

/** Width and height from a PNG IHDR or a JPEG frame header, else null. */
function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
  const u32 = (at: number): number =>
    ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng =
    b.length >= 24 &&
    pngMagic.every((v, i) => b[i] === v) &&
    b[12] === 0x49 && // I
    b[13] === 0x48 && // H
    b[14] === 0x44 && // D
    b[15] === 0x52; // R
  if (isPng) return { w: u32(16), h: u32(20) };
  if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) at += 1;
    else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) at += 2;
    else if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return { w: u16(at + 7), h: u16(at + 5) };
    } else if (marker === 0xd9 || marker === 0xda) return null;
    else at += 2 + u16(at + 2);
  }
  return null;
}
