#!/usr/bin/env node
/*
 * The Isdaris console's marble veins (maquette « Cartographe », validated 08/12): pale teal veins on a transparent
 * ground, tileable both ways, drawn once here and drifted by CSS in game (hud-isdaris.css).
 *   node tools/hud/isdaris-marbre.mjs   → public/hud/isdaris/marbre.png
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 512, H = 256;
// Value noise on a lattice that wraps, so the picture tiles without a seam.
const hash = (x, y, px, py) => {
  const h = Math.sin((((x % px) + px) % px) * 127.1 + (((y % py) + py) % py) * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
function noise(x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, px, py), b = hash(xi + 1, yi, px, py), c = hash(xi, yi + 1, px, py), d = hash(xi + 1, yi + 1, px, py);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Octaves over a 8×4 base lattice: x and y in tiles of the picture (0..1). */
function fbm(x, y) {
  let s = 0, a = 0.5, px = 8, py = 4;
  for (let i = 0; i < 5; i++) {
    s += a * noise(x * px, y * py, px, py);
    px *= 2; py *= 2; a *= 0.5;
  }
  return s;
}

const px = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  px[y * (W * 4 + 1)] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const q = fbm(u, v);
    const w = fbm(u + q * 0.35, v + q * 0.35);
    // Veins where a wave across the tile (whole periods, to keep it tileable) crosses zero, bent by the noise.
    const vein = Math.pow(1 - Math.abs(Math.sin(Math.PI * (2 * u + 1 * v) + w * 9)), 10);
    const cloud = fbm(u * 0.5 + 0.3, v * 0.5);
    const a = Math.min(1, vein * 0.8 + cloud * 0.22);
    const o = y * (W * 4 + 1) + 1 + x * 4;
    px[o] = 150; px[o + 1] = 212; px[o + 2] = 220; px[o + 3] = Math.round(a * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
const out = new URL('../../public/hud/isdaris/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('marbre.png', out), Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]));
console.log('public/hud/isdaris/marbre.png');
