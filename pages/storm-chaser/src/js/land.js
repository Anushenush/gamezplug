// The prairie as plain functions: its height, its fields, roads, farms, trees and poles. The same rules are in GLSL for
// the shaders (LAND_GLSL), so a wheel, a blade of wheat and the picture agree without any map being stored.
export const CELL = 480, ROAD = 4.1, DIRT = 3.3;
export const seed = { x: 0, z: 0 };
export function height(x, z) {
  return 4.5 * Math.sin(x * 0.0021 + 0.6) * Math.cos(z * 0.0026) + 1.3 * Math.sin(x * 0.0083 + z * 0.0049) + 0.5 * Math.sin(z * 0.017 - x * 0.006);
}
/** 0 to 1 from a cell and a channel. Whole numbers only, so that JavaScript and every graphics chip give the same. */
export function hash(i, j, k = 0) {
  let h = Math.imul(i + seed.x, 73856093) ^ Math.imul(j + seed.z, 19349663) ^ Math.imul(k, 83492791);
  h ^= h >>> 13; h = Math.imul(h, 1274126177); h ^= h >>> 16;
  return (h & 0xffff) / 65535;
}
export const cellOf = (v) => Math.floor(v / CELL);
/** 0 wheat, 1 pasture, 2 green rows, 3 ploughed. */
export const field = (i, j) => { const h = hash(i, j); return h < 0.42 ? 0 : h < 0.7 ? 1 : h < 0.86 ? 2 : 3; };
const near = (v) => { const m = ((v % CELL) + CELL) % CELL; return Math.min(m, CELL - m); };
/** What is under a wheel: "road", "dirt" or "field". Paved roads run along x, dirt roads along z. */
export const surface = (x, z) => (near(z) < ROAD + 0.4 ? "road" : near(x) < DIRT + 0.4 ? "dirt" : "field");
/** The farmstead of a cell, or null. */
export function farm(i, j) {
  if (hash(i, j, 1) > 0.5) return null;
  const west = hash(i, j, 2) < 0.5, x = (west ? 82 : CELL - 82) + i * CELL, z = j * CELL + 62;
  return { id: i + "," + j, i, j, x, z, turn: west ? 1 : -1 };
}
export function farmsNear(x, z, reach) {
  const out = [];
  for (let i = cellOf(x - reach); i <= cellOf(x + reach); i++) for (let j = cellOf(z - reach); j <= cellOf(z + reach); j++) { const f = farm(i, j); if (f && Math.hypot(f.x - x, f.z - z) < reach) out.push(f); }
  return out;
}
/** The trees of a cell: a windbreak along its far side, and a few round the farm. */
export function trees(i, j) {
  const out = [], f = farm(i, j), X = i * CELL, Z = j * CELL;
  const add = (x, z, k, s = 1) => out.push({ id: i + "," + j + "," + out.length, x, z, kind: hash(i * 31 + k, j * 17 + k, 5) < 0.5 ? 0 : 1, size: s * (0.8 + 0.5 * hash(i * 7 + k, j * 13 - k, 6)), turn: k * 2.4 });
  if (hash(i, j, 3) < 0.45) for (let k = 0; k < 24; k++) if (hash(i * 5 + k, j * 11 + k, 4) > 0.2) add(X + 56 + k * 15.6, Z + CELL - 24 + 5 * hash(i + k, j - k, 7), k);
  if (f) for (let k = 0; k < 7; k++) { const a = k * 0.62 + 0.4; add(f.x + Math.cos(a) * 41 * f.turn, f.z + 6 + Math.sin(a) * 36, 40 + k, 1.15); }
  return out;
}
export const LAND_GLSL = /* glsl */ `
  uniform ivec2 uSeed;
  float landH(vec2 p) { return 4.5 * sin(p.x * 0.0021 + 0.6) * cos(p.y * 0.0026) + 1.3 * sin(p.x * 0.0083 + p.y * 0.0049) + 0.5 * sin(p.y * 0.017 - p.x * 0.006); }
  vec3 landN(vec2 p) { float e = 2.0; return normalize(vec3(landH(p - vec2(e, 0.0)) - landH(p + vec2(e, 0.0)), 2.0 * e, landH(p - vec2(0.0, e)) - landH(p + vec2(0.0, e)))); }
  float cellHash(ivec2 c, int k) {
    c += uSeed; uint h = uint(c.x * 73856093) ^ uint(c.y * 19349663) ^ uint(k * 83492791);
    h ^= h >> 13; h *= 1274126177u; h ^= h >> 16; return float(h & 65535u) / 65535.0;
  }
  ivec2 cellAt(vec2 p) { return ivec2(floor(p / ${CELL}.0)); }
  float fieldAt(ivec2 c) { float h = cellHash(c, 0); return h < 0.42 ? 0.0 : h < 0.7 ? 1.0 : h < 0.86 ? 2.0 : 3.0; }
  vec2 roadD(vec2 p) { vec2 m = mod(p, ${CELL}.0); return min(m, ${CELL}.0 - m); } // metres to the dirt road (x) and the paved one (y)
  float yardAt(vec2 p, ivec2 c) { if (cellHash(c, 1) > 0.5) return 0.0; vec2 f = vec2(c) * ${CELL}.0 + vec2(cellHash(c, 2) < 0.5 ? 82.0 : ${CELL - 82}.0, 62.0); vec2 d = abs(p - f) - vec2(30.0, 26.0); return 1.0 - smoothstep(0.0, 14.0, length(max(d, 0.0))); }
`;
