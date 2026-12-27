// Reads the models Blender made (blender/make.py) and paints them: one lit material for everything solid, with colour,
// roughness and shade in the points. The same material can come apart piece by piece, which is how a barn is taken.
import * as THREE from "three";
import data from "../models/models.bin.gz";
import { rng } from "./util.js";
import { AIR_GLSL, U } from "./air.js";

// In the order of blender/make.py: colour, roughness, metal, light of its own.
const PAINT = [
  ["#dedcd3", .36, .05, 0], ["#3b3f43", .5, .35, 0], ["#232323", .9, 0, 0], ["#080b0d", .06, .3, 0], ["#8a8b8c", .38, .85, 0], ["#fff6e0", .2, 0, 1], ["#8c0d08", .3, 0, 2], ["#c9670f", .3, 0, 3],
  ["#1c1e20", .5, .2, 0], ["#d8660c", .5, 0, 0], ["#6b1d15", .9, 0, 0], ["#b9b6ab", .85, 0, 0], ["#8b8d8c", .5, .6, 0], ["#6f5336", .9, 0, 0], ["#40342a", .95, 0, 0], ["#38342f", .95, 0, 0],
  ["#3b3027", 1, 0, 0], ["#55682a", .9, 0, 0], ["#6d3a2a", .95, 0, 0], ["#a98a4a", 1, 0, 0], ["#1e4a22", .5, .1, 0], ["#b98a12", .5, .1, 0], ["#e8e4d0", .3, 0, 0], ["#0b0f12", .08, .2, 4],
  ["#dca514", .42, 0, 0], ["#b98468", .55, 0, 0], ["#7a2c08", .06, .6, 0], ["#c9cdd0", .3, .3, 0],
].map(([c, ...o]) => [new THREE.Color(c), ...o]);
const LEAF = 17;

/** name -> geometry. Points lie as steps from the one before, a byte plane each (blender/make.py, pack). */
export function unpack() {
  const v = new DataView(data.buffer, data.byteOffset), hl = v.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))), out = {}; let at = 4 + hl;
  const wide = (n) => { const o = new Int32Array(n); let last = 0; for (let i = 0; i < n; i++) { const d = data[at + i] | (data[at + n + i] << 8); last = (last + ((d >> 1) ^ -(d & 1))) & 0xffff; o[i] = last; } at += 2 * n; return o; };
  const byte = (n) => { const o = new Uint8Array(n); let last = 0; for (let i = 0; i < n; i++) { last = (last + data[at + i]) & 255; o[i] = last; } at += n; return o; };
  for (const [name, [n, t, step]] of Object.entries(head)) {
    const [x, y, z] = [wide(n), wide(n), wide(n)], [nx, ny] = [byte(n), byte(n)], mat = byte(n), ao = byte(n), index = wide(t * 3), s = (a) => ((a << 16) >> 16) * step;
    const pos = [], nor = [], idx = [...index], mats = [...mat], shade = [...ao];
    for (let i = 0; i < n; i++) { pos.push(s(x[i]), s(y[i]), s(z[i])); let a = nx[i] / 127 - 1, b = ny[i] / 127 - 1, c = 1 - Math.abs(a) - Math.abs(b); if (c < 0) [a, b] = [(1 - Math.abs(b)) * (a >= 0 ? 1 : -1), (1 - Math.abs(a)) * (b >= 0 ? 1 : -1)]; const l = Math.hypot(a, b, c); nor.push(a / l, b / l, c / l); }
    if (name === "truck") { for (let i = 0; i < n; i++) { pos.push(-pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor.push(-nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); mats.push(mats[i]); shade.push(shade[i]); } for (let i = 0; i < t * 3; i += 3) idx.push(n + index[i], n + index[i + 2], n + index[i + 1]); }
    out[name] = build(pos, nor, idx, mats, shade, name.startsWith("tree"));
  }
  return out;
}
function build(pos, nor, idx, mats, shade, tree) {
  const n = mats.length, g = new THREE.BufferGeometry(), col = new Float32Array(n * 3), rm = new Float32Array(n * 4), piece = new Float32Array(n * 4);
  // Loose pieces: points that share a place or a face belong together.
  const root = Array.from({ length: n }, (_, i) => i), find = (a) => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; }, join = (a, b) => { root[find(a)] = find(b); }, seen = new Map();
  for (let i = 0; i < n; i++) { const k = Math.round(pos[i * 3] * 200) + "," + Math.round(pos[i * 3 + 1] * 200) + "," + Math.round(pos[i * 3 + 2] * 200) + "," + mats[i]; if (seen.has(k)) join(i, seen.get(k)); else seen.set(k, i); }
  for (let i = 0; i < idx.length; i += 3) { join(idx[i], idx[i + 1]); join(idx[i], idx[i + 2]); }
  const sum = new Map(), r = rng(11); for (let i = 0; i < n; i++) { const k = find(i), s = sum.get(k) ?? sum.set(k, [0, 0, 0, 0, r()]).get(k); s[0] += pos[i * 3]; s[1] += pos[i * 3 + 1]; s[2] += pos[i * 3 + 2]; s[3]++; }
  for (let i = 0; i < n; i++) { const p = PAINT[mats[i]], s = sum.get(find(i)), v = 0.86 + s[4] * 0.28; const vary = (mats[i] >= 10 && mats[i] <= 15) || mats[i] === 11 ? v : 1; col.set([p[0].r * vary, p[0].g * vary, p[0].b * vary], i * 3); rm.set([p[1], p[2], p[3], shade[i] / 31], i * 4); piece.set([s[0] / s[3], s[1] / s[3], s[2] / s[3], s[4]], i * 4); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("aRM", new THREE.BufferAttribute(rm, 4)); g.setAttribute("aPiece", new THREE.BufferAttribute(piece, 4));
  if (tree) { const uv = new Float32Array(n * 2); let k = 0; for (let i = 0; i < n; i++) if (mats[i] === LEAF) { uv.set([[0, 0], [1, 0], [1, 1], [0, 1]][k++ & 3], i * 2); } else uv.set([-1, -1], i * 2); g.setAttribute("aUv", new THREE.BufferAttribute(uv, 2)); }
  g.setIndex(idx); return g;
}

/** A spray of leaves on twigs, for the cards of a tree. */
function leaves() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), r = rng(21);
  x.translate(128, 128); x.lineCap = "round";
  for (let i = 0; i < 15; i++) { const a = r() * 6.283, l = 50 + r() * 62; x.strokeStyle = "rgb(80,66,50)"; x.lineWidth = 2.2; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * l, Math.sin(a) * l); x.stroke(); }
  for (let i = 0; i < 330; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 116, s = 7 + r() * 8, b = 90 + r() * 150; x.save(); x.translate(Math.cos(a) * d, Math.sin(a) * d); x.rotate(r() * 6.283); x.fillStyle = `rgb(${b * 0.92 | 0},${b | 0},${b * 0.62 | 0})`; x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(0, -s * 0.75, s, 0); x.quadraticCurveTo(0, s * 0.75, -s, 0); x.fill(); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

// A piece taken by the wind: out of the wall when the wind reaches it, then round the tornado and up, or down close by.
const FLY = /* glsl */ `
  uniform vec4 uHit; uniform vec4 uTorL; // seconds since it was hit (below 0: standing); the tornado as this thing sees it
  mat3 turnBy(vec3 a, float t) { a = normalize(a); float s = sin(t), c = cos(t), k = 1.0 - c; return mat3(k * a.x * a.x + c, k * a.x * a.y + a.z * s, k * a.x * a.z - a.y * s, k * a.x * a.y - a.z * s, k * a.y * a.y + c, k * a.y * a.z + a.x * s, k * a.x * a.z + a.y * s, k * a.y * a.z - a.x * s, k * a.z * a.z + c); }
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  mat3 fly(inout vec3 p, vec4 pc) {
    float w = pc.w, td = uHit.x - (1.0 - clamp(pc.y / 11.0, 0.0, 1.0)) * 1.5 - w * 1.3; if (uHit.x < 0.0 || td <= 0.0) return mat3(1.0);
    float w2 = h1(w + 0.31), w3 = h1(w + 0.77); vec3 ax = vec3(w2 - 0.5, w3 - 0.5, w - 0.5) + 0.01, c = pc.xyz, rel = c - uTorL.xyz; mat3 m;
    if (w3 < 0.34) { // it drops near by, and stays
      float q = min(1.0, td / 1.8); vec2 dir = normalize(vec2(rel.z, -rel.x)) * (4.0 + 26.0 * w2) + vec2(w - 0.5, w2 - 0.5) * 9.0; c += vec3(dir.x, 0.0, dir.y) * (1.0 - (1.0 - q) * (1.0 - q)); c.y = mix(pc.y + 9.0 * q * (1.0 - q) * 2.0, 0.12 + w * 0.2, q * q); m = turnBy(ax, q * (5.0 + 8.0 * w)); p = c + m * (p - pc.xyz); return m;
    }
    float r0 = length(rel.xz), a = atan(rel.z, rel.x), k = 1.0 - exp(-td * 0.8), r = mix(r0, uTorL.w * (0.9 + 1.5 * w2) + 7.0, k); a -= (1.9 - w) * (0.55 + 22.0 / (uTorL.w + 16.0)) * (td - (1.0 - exp(-td * 1.6)) / 1.6);
    float y = c.y + (26.0 + 190.0 * w * w2) * (1.0 - exp(-td * 0.24)) * k; m = turnBy(ax, td * (3.0 + 6.0 * w2)); c = vec3(uTorL.x + cos(a) * r, y, uTorL.z + sin(a) * r); p = c + m * (p - pc.xyz) * smoothstep(26.0, 20.0, td); return m;
  }`;
let leafTex;
/** opts: fly (can come apart), tree, orbit (loose things that circle the tornado), cloth (a coat that flaps), mud. */
export function solid(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: o.tree || o.fly || o.orbit ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: Boolean(o.tree) }); m.own = { uHit: { value: new THREE.Vector4(-1, 0, 0, 0) }, uTorL: { value: new THREE.Vector4(0, 0, 999, 40) }, uMud: { value: 0 }, uBrake: { value: 0 }, uLights: { value: 1 }, uLeaf: { value: o.tree ? (leafTex ??= leaves()) : null } };
  m.customProgramCacheKey = () => JSON.stringify(o);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, m.own);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      attribute vec4 aRM, aPiece; varying vec4 vRM; varying vec3 vW, vO; varying float vPc; ${o.tree ? "attribute vec2 aUv; varying vec2 vLeaf; uniform vec4 uTor, uShape; uniform vec3 uWind; uniform float uTime;" : ""} ${o.cloth ? "uniform float uTime;" : ""} ${o.orbit ? "uniform vec4 uTor, uShape; uniform float uTime;" : ""} ${o.fly || o.orbit ? FLY : ""} mat3 gM = mat3(1.0);`)
      .replace("#include <beginnormal_vertex>", `vec3 transformed = vec3(position); vRM = aRM; vO = position; vPc = aPiece.w;
        ${o.fly ? "gM = fly(transformed, aPiece);" : ""}
        ${o.orbit ? `{ vec4 q = aSeed; float R = uTor.w, t = uTime * (0.5 + q.y * 0.6) + q.x * 40.0, life = fract(t * 0.035), a = q.x * 6.283 - uTime * (0.45 + 26.0 / (R + 16.0)) * (1.35 - q.z * 0.6), r = R * (0.75 + 1.5 * q.z) + 6.0 + 24.0 * life, y = 2.0 + (20.0 + 170.0 * q.w * q.y) * life; gM = turnBy(q.xyz - 0.5 + 0.01, uTime * (2.0 + 5.0 * q.w));
          transformed = gM * (position * (0.6 + 1.1 * q.w)) * smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.85, life) * step(q.z, uShape.w * 1.2 - 0.15) + vec3(uTor.x + cos(a) * r, uTor.y + y, uTor.z + sin(a) * r); }` : ""}
        ${o.cloth ? "{ float q = smoothstep(1.1, 0.4, position.y); transformed.xz += vec2(sin(uTime * 11.0 + position.y * 9.0 + position.z * 6.0), cos(uTime * 9.0 + position.x * 8.0)) * 0.03 * q * step(0.12, vRM.x) * step(vRM.x, 0.45); }" : ""}
        vec3 objectNormal = gM * vec3(normal);
        ${o.tree ? `vLeaf = aUv; { vec4 w0 = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec2 q = w0.xz - uTor.xz; float l = length(q) + 1.0, k = pow(clamp((uTor.w + 34.0) / l, 0.0, 1.0), 0.8) * uShape.w; q /= l; vec2 w = vec2(q.y, -q.x) * k * 0.62 - q * k * 0.5 + uWind.xz * 0.004; float y = position.y / 9.0;
          vec2 sway = w * (0.85 + 0.25 * sin(uTime * 2.6 + w0.x)) * y * y * 5.5 + w * 0.6 * sin(uTime * 9.0 + position.x * 3.0 + w0.z) * y; transformed += (vec4(sway.x, 0.0, sway.y, 0.0) * instanceMatrix).xyz; transformed.y -= dot(sway, sway) * 0.045; if (aUv.x >= 0.0) objectNormal = normalize(position - vec3(0.0, 4.6, 0.0) + vec3(0.0, 1.5, 0.0)); }` : ""}`)
      .replace("#include <begin_vertex>", "").replace("#include <fog_vertex>", `vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq;\n#endif\n vW = (modelMatrix * wq).xyz;`);
    if (o.orbit) s.vertexShader = s.vertexShader.replace("attribute vec4 aRM", "attribute vec4 aSeed; attribute vec4 aRM");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec4 vRM; varying vec3 vW, vO; varying float vPc; uniform float uMud, uBrake, uLights; ${o.tree ? "uniform sampler2D uLeaf; varying vec2 vLeaf;" : ""} ${AIR_GLSL} float gW = 0.0;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        ${o.mud || o.cloth || o.fly || o.orbit ? "" : "if (length(vW - cameraPosition) < 4.0 + 5.0 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;"} // nothing stands right in front of the lens
        ${o.tree ? "if (vLeaf.x >= 0.0) { vec4 lf = texture2D(uLeaf, vLeaf); if (lf.a < 0.3) discard; diffuseColor.rgb *= lf.rgb / lf.a * 2.6; diffuseColor.a = clamp((lf.a - 0.45) / max(fwidth(lf.a), 0.001) + 0.5, 0.0, 1.0); }" : ""}
        { vec2 tq = ${o.mud ? "vec2(vO.x * 0.7 + vO.z, vO.y + vO.x * 0.3)" : "vec2(vO.x + vO.z, vO.y * 0.35 + vO.x * 0.2)"} + vPc * 7.0; vec4 a = texture2D(uNoise, tq * ${o.mud ? "0.55" : "0.21"}), b = texture2D(uNoise, tq * vec2(1.7, 0.13)); 
          ${o.mud ? `float low = smoothstep(1.7, 0.35, vO.y + (a.r - 0.5) * 1.6), mud = clamp(low * (0.12 + 0.75 * uMud) + smoothstep(0.62, 0.8, a.g + uMud * 0.35) * 0.55 * uMud, 0.0, 0.92) * step(vRM.z, 0.5); gW = mud; diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.2 * a.r), vec3(0.21, 0.15, 0.10) * (0.6 + 0.8 * a.r), mud);`
    : `diffuseColor.rgb *= 0.62 + 0.5 * a.r + 0.36 * (b.r - 0.3) + 0.16 * (a.b - 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.10, 0.08), smoothstep(1.3, 0.0, vO.y) * 0.45 * a.g * 1.6);`} }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(vRM.x, 0.95, gW) * (1.0 - 0.32 * uWet * step(0.3, vRM.x));").replace("#include <metalnessmap_fragment>", "float metalnessFactor = vRM.y * (1.0 - gW);")
      .replace("#include <emissivemap_fragment>", `{ float e = vRM.z; if (e > 0.5 && e < 1.5) totalEmissiveRadiance += vec3(1.0, 0.93, 0.78) * 5.5 * uLampOn * uLights; else if (e > 1.5 && e < 2.5) totalEmissiveRadiance += vec3(1.0, 0.03, 0.012) * (0.45 * uLampOn + 3.2 * uBrake); else if (e > 2.5 && e < 3.5) totalEmissiveRadiance += vec3(1.0, 0.34, 0.02) * 4.2 * step(0.5, fract(uTime * 1.25 + step(0.0, vO.x) * 0.5)) * uLights; else if (e > 3.5) totalEmissiveRadiance += vec3(1.0, 0.62, 0.25) * 0.5 * step(0.72, vPc) * smoothstep(0.5, 1.2, uLampOn); }`)
      .replace("#include <aomap_fragment>", "{ float ao = vRM.w; reflectedLight.indirectDiffuse *= 0.12 + 0.88 * ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= 0.35 + 0.65 * ao; reflectedLight.directSpecular *= ao; }")
      .replace("#include <opaque_fragment>", `${o.cloth ? "outgoingLight += diffuseColor.rgb * (0.16 + 0.42 * max(0.0, dot(normal, normalize(vec3(0.35, 0.3, 1.0))))) * vRM.w; // the lamp on the camera" : ""}
 outgoingLight += diffuseColor.rgb * sparks(vW, inverseTransformDirection(normal, viewMatrix)) * ${o.mud ? "0.6" : "1.2"} * vRM.w; outgoingLight *= 1.0 - 0.35 * exp(-pow(length(vW.xz - uTor.xz) / 700.0, 2.0)); outgoingLight = haze(outgoingLight, vW);\n#include <opaque_fragment>`);
  };
  return m;
}
