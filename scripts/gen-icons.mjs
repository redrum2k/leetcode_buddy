/**
 * Toolbar icons: Blink the firefly, drawn with plain maths so this needs no native
 * dependency. A simplified version of the character in src/companion/art.ts (same
 * colours); keep the two in step if the character changes.
 *
 * Run: pnpm gen-icons  → public/icons/icon{16,48,128}.png (transparent background)
 */
import { deflateSync } from 'zlib';
import { writeFileSync, mkdirSync } from 'fs';

mkdirSync('public/icons', { recursive: true });

const INK = [0x1c, 0x1e, 0x2e];
const HEAD = [0x30, 0x34, 0x5a];
const WING = [0xdc, 0xeb, 0xff];
const TAIL = [0xd6, 0xf4, 0x5c];
const WHITE = [0xff, 0xff, 0xff];

// Everything is laid out on a 16×16 grid and painted back to front.
// An ellipse: centre, radii, rotation in degrees, fill, and outline width (0 = none).
function shapes(size) {
  const line = size <= 16 ? 0.95 : 0.7;
  const list = [
    { cx: 3.2, cy: 8.8, rx: 3.0, ry: 1.9, rot: -25, fill: WING, line },
    { cx: 12.8, cy: 8.8, rx: 3.0, ry: 1.9, rot: 25, fill: WING, line },
    { cx: 8, cy: 11.7, rx: 3.4, ry: 3.6, rot: 0, fill: TAIL, line },
  ];
  if (size > 16) {
    // Antennae: a stalk of small dots ending in a bead.
    for (const side of [-1, 1]) {
      for (let t = 0; t <= 1; t += 0.125) {
        list.push({ cx: 8 + side * (1.6 + 2.0 * t), cy: 2.2 - 3.6 * t + 0.9 * t * t, rx: 0.36, ry: 0.36, rot: 0, fill: INK, line: 0 });
      }
      list.push({ cx: 8 + side * 3.7, cy: -0.6, rx: 0.85, ry: 0.85, rot: 0, fill: INK, line: 0 });
    }
  }
  list.push({ cx: 8, cy: 5.8, rx: 4.6, ry: 4.4, rot: 0, fill: HEAD, line });
  list.push({ cx: 6.2, cy: 5.8, rx: 1.5, ry: 1.5, rot: 0, fill: WHITE, line: 0 });
  list.push({ cx: 9.8, cy: 5.8, rx: 1.5, ry: 1.5, rot: 0, fill: WHITE, line: 0 });
  if (size > 16) {
    list.push({ cx: 6.45, cy: 5.95, rx: 0.75, ry: 0.75, rot: 0, fill: INK, line: 0 });
    list.push({ cx: 10.05, cy: 5.95, rx: 0.75, ry: 0.75, rot: 0, fill: INK, line: 0 });
  }
  if (size <= 16) return list;
  // Larger icons have room for antennae: shrink the figure and move it down to fit them.
  const k = 0.86;
  return list.map((s) => ({ ...s, cx: 8 + (s.cx - 8) * k, cy: 2.1 + s.cy * k, rx: s.rx * k, ry: s.ry * k, line: s.line * k }));
}

/** Colour at a point on the 16-unit grid, or null where nothing is drawn. */
function sample(list, x, y) {
  let colour = null;
  for (const s of list) {
    const a = (s.rot * Math.PI) / 180;
    const dx = x - s.cx;
    const dy = y - s.cy;
    const u = dx * Math.cos(a) + dy * Math.sin(a);
    const v = -dx * Math.sin(a) + dy * Math.cos(a);
    const outer = (u / (s.rx + s.line / 2)) ** 2 + (v / (s.ry + s.line / 2)) ** 2;
    if (outer > 1) continue;
    const inner = (u / (s.rx - s.line / 2)) ** 2 + (v / (s.ry - s.line / 2)) ** 2;
    colour = s.line > 0 && inner > 1 ? INK : s.fill;
  }
  return colour;
}

function render(size) {
  const SS = 4; // 4×4 samples per pixel for smooth edges
  const list = shapes(size);
  const rgba = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample(list, ((px + (sx + 0.5) / SS) / size) * 16, ((py + (sy + 0.5) / SS) / size) * 16);
          if (c) { r += c[0]; g += c[1]; b += c[2]; hits++; }
        }
      }
      const i = (py * size + px) * 4;
      if (hits) {
        rgba[i] = Math.round(r / hits);
        rgba[i + 1] = Math.round(g / hits);
        rgba[i + 2] = Math.round(b / hits);
        rgba[i + 3] = Math.round((hits / (SS * SS)) * 255);
      }
    }
  }
  return rgba;
}

// ── Minimal PNG writer ───────────────────────────────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeB = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeB, data])), 0);
  return Buffer.concat([len, typeB, data, crc]);
}
function png(size, rgba) {
  const row = size * 4;
  const raw = Buffer.alloc((row + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (row + 1)] = 0; // filter: none
    raw.set(rgba.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  const file = png(size, render(size));
  writeFileSync(`public/icons/icon${size}.png`, file);
  console.log(`Generated icon${size}.png (${file.length} bytes)`);
}
