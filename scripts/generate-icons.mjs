/**
 * Draws the app icon (five equalizer bars on a dark tile) and writes the PNGs
 * used by the web app manifest, iOS and the favicon. No dependencies.
 *   npm run icons
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BG = [10, 10, 12];
const BAR = [255, 77, 46];
const PEAK = [255, 209, 102];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** An .ico file holding one PNG image (supported by every current browser). */
function encodeIco(size, png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(1, 4); // one image
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12); // offset
  return Buffer.concat([header, entry, png]);
}

/** Bar heights (fraction of the art box), like a frozen spectrum analyser. */
const BARS = [0.42, 0.78, 1, 0.62, 0.34];

/**
 * @param {number} size output size in px
 * @param {{ rounded: boolean, scale: number }} opts scale < 1 keeps the art
 *   inside the maskable safe zone
 */
function drawIcon(size, { rounded, scale }) {
  const SS = 4; // supersampling for smooth edges
  const out = Buffer.alloc(size * size * 4);
  const corner = 0.22;
  const box = 0.56 * scale; // art width and height
  const barW = box / (BARS.length * 1.6 - 0.6);
  const step = barW * 1.6;
  const left = 0.5 - box / 2;
  const bottom = 0.5 + box / 2;
  const insideRoundedRect = (u, v, x0, y0, x1, y1, r) => {
    if (u < x0 || u > x1 || v < y0 || v > y1) return false;
    const dx = Math.max(x0 + r - u, u - (x1 - r), 0);
    const dy = Math.max(y0 + r - v, v - (y1 - r), 0);
    return dx * dx + dy * dy <= r * r;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          if (rounded && !insideRoundedRect(u, v, 0, 0, 1, 1, corner)) continue;
          let color = BG;
          BARS.forEach((h, i) => {
            const x0 = left + i * step;
            const top = bottom - h * box;
            if (insideRoundedRect(u, v, x0, top, x0 + barW, bottom, barW / 2)) {
              // The top of each bar glows like a peak meter.
              color = v < top + barW * 1.1 ? PEAK : BAR;
            }
          });
          acc[0] += color[0];
          acc[1] += color[1];
          acc[2] += color[2];
          acc[3] += 255;
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      const cover = acc[3] / 255 || 1;
      out[i] = Math.round(acc[0] / cover);
      out[i + 1] = Math.round(acc[1] / cover);
      out[i + 2] = Math.round(acc[2] / cover);
      out[i + 3] = Math.round(acc[3] / n);
    }
  }
  return encodePng(size, out);
}

const root = path.resolve(import.meta.dirname, "..");
const targets = [
  ["public/icons/icon-192.png", 192, { rounded: true, scale: 1 }],
  ["public/icons/icon-512.png", 512, { rounded: true, scale: 1 }],
  ["public/icons/maskable-512.png", 512, { rounded: false, scale: 0.78 }],
  ["src/app/icon.png", 64, { rounded: true, scale: 1 }],
  ["src/app/apple-icon.png", 180, { rounded: false, scale: 0.9 }],
];
for (const [file, size, opts] of targets) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, drawIcon(size, opts));
  console.log(`wrote ${file} (${size}×${size})`);
}
fs.writeFileSync(
  path.join(root, "src/app/favicon.ico"),
  encodeIco(32, drawIcon(32, { rounded: true, scale: 1 })),
);
console.log("wrote src/app/favicon.ico (32×32)");
