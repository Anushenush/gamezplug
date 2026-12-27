// The storm: the light and haze everything shares (U, AIR_GLSL), the cloud deck and the tornado. Clouds and funnel are
// soft, so they are drawn small, each into a picture of its own, and laid into the sharp scene: the clouds as its
// background, the tornado on a sheet that stands where the tornado's near edge is, so that what is closer covers it.
import * as THREE from "three";
import { noise2, noise3, rng } from "./util.js";
import { LAND_GLSL, height } from "./land.js";

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = (h) => new THREE.Color(h);
export const U = {
  uTime: { value: 0 }, uNoise: { value: null }, uVol: { value: null }, uSeed: { value: new Int32Array(2) },
  uGap: { value: V3(-0.8, 0.1, -0.6).normalize() }, uGapCol: { value: C("#fff") }, uHaze: { value: C("#fff") }, uCloud: { value: C("#fff") }, uCloudHi: { value: C("#fff") }, uAmb: { value: C("#fff") }, uDust: { value: C("#fff") },
  uTor: { value: new THREE.Vector4(0, 0, 400, 40) },   // where it stands, and its radius at the ground
  uShape: { value: new THREE.Vector4(1.8, 0.3, 1.2, 1) }, // how much it widens, how it snakes, how fast it turns, how strong it is
  uLean: { value: new THREE.Vector2() }, uFlash: { value: 0 }, uFlashAt: { value: V3() }, uPop: { value: new THREE.Vector4(0, 0, 0, 0) },
  uLamp: { value: V3() }, uLampDir: { value: V3(0, 0, 1) }, uLampOn: { value: 1 }, uTruck: { value: new THREE.Vector4() }, uWet: { value: 0.4 }, uWind: { value: V3() }, uSee: { value: 2600 },
};
export const TOP = 430; // metres to where the funnel meets the cloud

export const AIR_GLSL = /* glsl */ `
  uniform float uTime, uFlash, uLampOn, uWet, uSee; uniform sampler2D uNoise;
  uniform vec3 uGap, uGapCol, uHaze, uCloud, uCloudHi, uAmb, uDust, uFlashAt, uLamp, uLampDir, uWind;
  uniform vec4 uTor, uShape, uPop, uTruck; uniform vec2 uLean;
  float gapAt(vec2 d) { return 0.5 + 0.5 * dot(normalize(d + 1e-5), normalize(uGap.xz)); }
  vec3 horizon(vec3 d) { float g = gapAt(d.xz); return mix(uHaze, uGapCol, pow(g, 5.0) * 0.8 + g * g * 0.1) * (1.0 + uFlash * 0.8); }
  vec3 haze(vec3 c, vec3 p) { vec3 d = p - cameraPosition; float l = length(d); float a = 1.0 - exp(-pow(l / uSee, 1.25)); return mix(c, horizon(d / max(l, 0.01)) * 0.82, a); }
  // Lamps and flashes on something at p that faces n.
  vec3 sparks(vec3 p, vec3 n) {
    vec3 c = vec3(0.62, 0.72, 1.0) * uFlash * (0.35 + 0.65 * max(0.0, dot(n, normalize(uFlashAt - p))));
    vec3 a = uPop.xyz - p; c += vec3(0.25, 1.0, 0.85) * uPop.w * 900.0 / (dot(a, a) + 60.0) * (0.4 + 0.6 * max(0.0, dot(n, normalize(a))));
    vec3 b = p - uLamp; float l = length(b); b /= max(l, 0.01); float k = dot(b, uLampDir);
    c += vec3(1.0, 0.93, 0.78) * uLampOn * smoothstep(0.80, 0.985, k) * smoothstep(1.0, 5.0, l) * 260.0 / (l * l + 90.0) * exp(-l / 70.0) * (0.25 + 0.75 * max(0.0, dot(n, -b)));
    return c;
  }
`;

/** Four kinds of noise in one tile (soft, billowed, fine, grain), and a small block of it for the funnel. */
export function makeNoise() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(5);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    let f = 0, b = 0, a = 0.5; for (let o = 0, s = 4; o < 6; o++, s *= 2) { const v = noise2((x / n) * s + o * 9.1 * 0, (y / n) * s, s); f += v * a; b += Math.abs(v) * a; a *= 0.5; }
    d[i] = Math.max(0, Math.min(255, 128 + f * 190)); d[i + 1] = Math.max(0, Math.min(255, b * 480)); d[i + 2] = Math.max(0, Math.min(255, 128 + (noise2((x / n) * 64, (y / n) * 64, 64) + 0.6 * noise2((x / n) * 128, (y / n) * 128, 128)) * 110)); d[i + 3] = r() * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.uNoise.value = t;
  const m = 48, v = new Uint8Array(m * m * m); // it tiles: each octave is mixed with itself one block further on
  const at = (x, y, z, s) => { const q = s / m, X = x * q, Y = y * q, Z = z * q, a = x / m, b = y / m, c = z / m; let o = 0; for (let k = 0; k < 8; k++) { const i = k & 1, j = (k >> 1) & 1, l = k >> 2; o += noise3(X - i * s + 40, Y - j * s + 40, Z - l * s + 40) * (i ? a : 1 - a) * (j ? b : 1 - b) * (l ? c : 1 - c); } return o; };
  for (let z = 0, i = 0; z < m; z++) for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) v[i++] = Math.max(0, Math.min(255, 128 + (at(x, y, z, 5) * 0.62 + at(x, y, z, 11) * 0.38) * 230));
  const w = new THREE.Data3DTexture(v, m, m, m); w.format = THREE.RedFormat; w.wrapS = w.wrapT = w.wrapR = THREE.RepeatWrapping; w.minFilter = w.magFilter = THREE.LinearFilter; w.unpackAlignment = 1; w.needsUpdate = true; U.uVol.value = w;
}

const RAY_VS = /* glsl */ `varying vec3 vDir; uniform mat4 uInv; void main() { vec4 p = uInv * vec4(position.xy, 1.0, 1.0); vDir = p.xyz / p.w - cameraPosition; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const SKY = /* glsl */ `
  float deck(vec2 p, out float fine) { // how far the cloud base hangs below (or stands above) its usual height
    vec2 q = p - uTor.xz; float r = length(q); float a = -uTime * 0.028 - log(r + 90.0) * 1.35; vec2 s = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
    vec2 far = p + vec2(uTime * 14.0, uTime * 5.0); float k = smoothstep(2300.0, 700.0, r);
    vec4 A = mix(texture2D(uNoise, far / 5200.0), texture2D(uNoise, s / 3300.0 + 0.3), k), B = mix(texture2D(uNoise, far / 1500.0 + 0.4), texture2D(uNoise, s / 1150.0), k);
    fine = mix(texture2D(uNoise, far / 640.0 + A.r * 0.35).r, texture2D(uNoise, vec2(s.x / 520.0, s.y / 520.0) + A.r * 0.4).r, k);
    float n = (A.r - 0.5) * 1.7 + (B.r - 0.5) * 0.75 + (0.35 - B.g) * 0.25;
    float wall = exp(-pow(r / (330.0 + uTor.w * 1.6), 2.4)), ring = exp(-pow((r - 900.0) / 300.0, 2.0));
    return n * 190.0 - (wall * 165.0 + ring * 40.0) * (0.35 + 0.65 * uShape.w);
  }
  vec3 skyAt(vec3 d, int steps) {
    vec3 hz = horizon(d); float el = d.y; if (el < 0.004) return hz;
    vec2 u = d.xz / max(length(d.xz), 0.001); float g = gapAt(d.xz), t = 520.0 / el, f = 0.0, h = 0.0; vec2 p;
    for (int i = 0; i < steps; i++) { p = cameraPosition.xz + d.xz * min(t, 26000.0); h = deck(p, f); t = mix(t, max(60.0, (520.0 + h) / el), 0.7); }
    p = cameraPosition.xz + d.xz * min(t, 26000.0); vec2 L = normalize(uGap.xz); float f2, h2 = deck(p + L * 130.0, f2);
    float soft = exp(-min(t, 26000.0) / 4200.0), lit = clamp(0.40 + (h2 - h) * 0.0056 + (f - f2) * 0.30 * soft + (f - 0.5) * 0.35 * soft, 0.0, 1.0), r = length(p - uTor.xz);
    vec3 c = mix(uCloud, uCloudHi, lit * lit) * (0.72 + 0.5 * smoothstep(-160.0, 120.0, h)); c *= 1.0 - 0.42 * exp(-pow(r / 620.0, 2.0));
    c += uGapCol * pow(lit, 3.0) * 0.20 * smoothstep(200.0, 5200.0, dot(p - cameraPosition.xz, L));
    c += vec3(0.55, 0.62, 1.0) * uFlash * (0.25 + 2.2 * exp(-length(p - uFlashAt.xz) / 750.0)) * (0.3 + 0.9 * f);
    // Past the edge of the storm the sky is open: the bright band under the cloud.
    float edge = smoothstep(3900.0, 5600.0, dot(p - cameraPosition.xz, L) + (texture2D(uNoise, p / 4000.0).r - 0.5) * 2600.0);
    vec3 open = mix(uGapCol * 1.25, mix(uGapCol, vec3(0.38, 0.5, 0.62), 0.75) * 0.9, smoothstep(0.0, 0.2, el)); c = mix(c, open, edge);
    c = mix(hz, c, exp(-min(t, 26000.0) / 6800.0) * smoothstep(0.0, 0.05, el));
    // Rain falling out of the far side of the storm.
    float side = dot(u, normalize(vec2(-L.y, L.x) * 0.55 - L)); vec2 ra = vec2(atan(u.y, u.x) * 2.4, el * 0.7);
    float rain = smoothstep(0.1, 0.9, side) * smoothstep(0.36, 0.0, el) * (0.55 + 0.9 * texture2D(uNoise, ra + vec2(uTime * 0.0015, uTime * 0.004)).r); c = mix(c, uHaze * 0.62, clamp(rain, 0.0, 0.85));
    return c;
  }
`;
const FUNNEL = /* glsl */ `
  precision highp sampler3D; uniform sampler3D uVol; uniform float uDither; varying vec3 vDir;
  vec2 axis(float y) { float k = y / ${TOP}.0; return uTor.xz + uLean * k * k + uShape.y * vec2(sin(y * 0.013 + uTime * 0.45), cos(y * 0.0105 + uTime * 0.36)) * (16.0 + uTor.w * 0.3) * smoothstep(0.0, 0.35, k) * (1.15 - k); }
  float wide(float y) { float k = clamp(y / ${TOP}.0, 0.0, 1.0); return uTor.w * (0.72 + 0.28 * exp(-y / 40.0) + uShape.x * pow(k, 1.55)) + 210.0 * pow(k, 5.0); }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec3 d = normalize(vDir), o = cameraPosition; float base = uTor.y, S = uTor.w * 2.5 + 46.0, R = max(wide(${TOP}.0) + 40.0, S);
    vec2 mid = uTor.xz + uLean * 0.3; float a = dot(d.xz, d.xz) + 1e-6; vec2 q = o.xz - mid; float b = dot(q, d.xz), disc = b * b - a * (dot(q, q) - R * R);
    gl_FragColor = vec4(0.0); if (disc <= 0.0) return;
    disc = sqrt(disc); float t0 = max(0.5, (-b - disc) / a), t1 = (-b + disc) / a; float top = base + ${TOP}.0;
    if (d.y > 0.0) t1 = min(t1, (top - o.y) / d.y); else { t1 = min(t1, (o.y - base) / max(1e-4, -d.y)); }
    if (t1 <= t0) return;
    float n = float(STEPS), dt = (t1 - t0) / n, t = t0 + dt * fract(ign(gl_FragCoord.xy) + uDither), T = 1.0; vec3 c = vec3(0.0); vec2 L = normalize(uGap.xz); float back = 0.5 + 0.5 * dot(d.xz, L);
    vec3 warm = uGapCol * (0.30 + 1.5 * pow(back, 6.0)), cool = mix(uCloud, uCloudHi, 0.55) * 1.05 + uAmb * 0.13 + vec3(0.6, 0.7, 1.0) * uFlash * 0.5;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = o + d * t; float y = p.y - base; vec2 ax = axis(y), e = p.xz - ax; float r = length(e), w = wide(y);
      if (r < max(w * 1.35, S) && y < ${TOP}.0) {
        float an = uTime * uShape.z + y * 0.011; vec2 s = mat2(cos(an), sin(an), -sin(an), cos(an)) * e;
        float sc = 0.9 / (uTor.w + 34.0); vec3 np = vec3(s * sc, y * sc * 0.55 - uTime * 0.13); float nz = texture(uVol, np).r; float nf = texture(uVol, np * 3.1 + 0.37).r; float band = texture2D(uNoise, vec2(atan(e.y, e.x) / 6.2832 + uTime * uShape.z / 6.2832 * 1.35 + y * 0.0042, y * 0.0021 - uTime * 0.05)).r; float m = nz * 0.52 + nf * 0.24 + band * 0.24; m = clamp((m - 0.5) * 1.55 + 0.5, 0.0, 1.0);
        float x = r / w, body = smoothstep(1.06, 0.80, x + (m - 0.5) * (0.85 + 0.35 * uShape.y)) * smoothstep(${TOP}.0, ${TOP - 95}.0, y + (nz - 0.5) * 90.0) * smoothstep(1.0 - uShape.w, 1.12 - uShape.w, y / ${TOP}.0 + 0.115 * step(0.985, uShape.w));
        float sk = r / S, dust = exp(-y / (12.0 + uTor.w * 0.5) * (1.0 + 0.5 * sk)) * smoothstep(1.0, 0.25, sk + (m - 0.5) * 1.1) * smoothstep(0.25, 0.75, m + 0.28 * (1.0 - sk)) * uShape.w;
        float den = body * (3.4 / (uTor.w + 16.0)) + dust * (2.6 / (uTor.w + 22.0));
        if (den > 0.0004) {
          // How much of the funnel the light has come through to get here, from the circle it cuts at this height.
          float al = dot(e, L), pe = abs(dot(e, vec2(-L.y, L.x))), way = max(0.0, sqrt(max(0.0, w * w - pe * pe)) - al), sun = exp(-way * 2.4 / (w + 8.0)) * (0.35 + 1.25 * m);
          float up = smoothstep(0.35, 1.0, y / ${TOP}.0); vec3 col = cool * (0.16 + 0.95 * m) * (1.0 - 0.42 * up) + warm * sun * 0.62 * (1.0 - 0.72 * up); vec3 dc = uDust * (uAmb * (0.5 + 0.8 * m) + uGapCol * (0.25 + 0.7 * sun) + vec3(0.6, 0.7, 1.0) * uFlash * 0.5); float dk = dust * 2.6 / (dust * 2.6 + body * 3.4 + 0.001); col = mix(col, dc, clamp(dk + 0.5 * exp(-y / 45.0), 0.0, 1.0));
          vec3 pp = uPop.xyz - p; col += vec3(0.25, 1.0, 0.85) * uPop.w * 500.0 / (dot(pp, pp) + 700.0);
          float k = 1.0 - exp(-den * dt); c += T * k * haze(col, p); T *= 1.0 - k; if (T < 0.02) { T = 0.0; break; }
        }
      }
      t += dt;
    }
    gl_FragColor = vec4(c, 1.0 - T);
  }`;

const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; };

export class Air {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = new THREE.Scene(); this.inv = { value: new THREE.Matrix4() }; this.dither = { value: 0 };
    const mat = (fs, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, uInv: this.inv, uDither: this.dither }, vertexShader: RAY_VS, fragmentShader: fs, depthTest: false, depthWrite: false, ...o });
    this.sky = mat(`varying vec3 vDir; ${AIR_GLSL} ${SKY} void main() { gl_FragColor = vec4(skyAt(normalize(vDir), 3), 1.0); }`);
    this.funnel = mat(AIR_GLSL + FUNNEL, { defines: { STEPS: 30 } });
    this.quad = new THREE.Mesh(tri(), this.sky); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const rt = () => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.skyRT = rt(); this.torRT = rt();
    // The two pictures in the scene: the sky behind everything, the tornado on a sheet at its near edge.
    this.size = { value: new THREE.Vector2(1, 1) };
    this.back = new THREE.Mesh(tri(), new THREE.ShaderMaterial({ uniforms: { t: { value: this.skyRT.texture }, uSize: this.size }, depthWrite: false, depthTest: true, vertexShader: "void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }", fragmentShader: "uniform sampler2D t; uniform vec2 uSize; void main() { gl_FragColor = vec4(texture2D(t, gl_FragCoord.xy / uSize).rgb, 1.0); }" })); this.back.frustumCulled = false; this.back.renderOrder = 5;
    this.sheet = new THREE.Mesh(tri(), new THREE.ShaderMaterial({ uniforms: { t: { value: this.torRT.texture }, uSize: this.size, uZ: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: "uniform float uZ; void main() { gl_Position = vec4(position.xy, uZ, 1.0); }",
      fragmentShader: "uniform sampler2D t; uniform vec2 uSize; void main() { vec2 u = gl_FragCoord.xy / uSize, p = 0.7 / vec2(textureSize(t, 0)); gl_FragColor = 0.25 * (texture2D(t, u + p) + texture2D(t, u - p) + texture2D(t, u + vec2(p.x, -p.y)) + texture2D(t, u + vec2(-p.x, p.y))); }" })); this.sheet.frustumCulled = false; this.sheet.renderOrder = 6;
    scene.add(this.back, this.sheet); this.v = new THREE.Vector4();
    // What wet paint and glass mirror: the same sky on a ball.
    this.env = new THREE.Scene(); this.env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: U, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }", fragmentShader: `varying vec3 vDir; ${AIR_GLSL} ${SKY} void main() { vec3 d = normalize(vDir); vec3 c = d.y > 0.0 ? skyAt(d, 1) : horizon(d) * mix(0.55, 0.16, smoothstep(0.0, -0.25, d.y)); gl_FragColor = vec4(c, 1.0); }` })));
    this.pm = new THREE.PMREMGenerator(renderer);
  }
  bake(scene) { const old = this.envRT; this.envRT = this.pm.fromScene(this.env, 0, 0.1, 200); scene.environment = this.envRT.texture; old?.dispose(); }
  resize(w, h, q) { this.size.value.set(w, h); const s = Math.min(1, q.sky / h), t = Math.min(1, q.tor / h); this.skyRT.setSize(Math.max(4, Math.round(w * s)), Math.max(4, Math.round(h * s))); this.torRT.setSize(Math.max(4, Math.round(w * t)), Math.max(4, Math.round(h * t))); if (this.funnel.defines.STEPS !== q.steps) { this.funnel.defines.STEPS = q.steps; this.funnel.needsUpdate = true; } }
  render(cam) {
    this.inv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); this.dither.value = (this.dither.value + 0.61803) % 1;
    const T = U.uTor.value, d = Math.hypot(cam.position.x - T.x, cam.position.z - T.z) - T.w * 1.6 - 20, z = Math.max(this.least ?? 16, d), v = this.v.set(0, 0, -z, 1).applyMatrix4(cam.projectionMatrix); this.sheet.material.uniforms.uZ.value = v.z / v.w;
    for (const [m, t] of [[this.sky, this.skyRT], [this.funnel, this.torRT]]) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, cam); }
  }
}

/** The three storms. Colours are light, not paint: they are in linear steps after three.js reads them. */
export const STORMS = [
  { name: "Rope", size: "a thin rope", R: 13, wide: 1.5, snake: 1.5, turn: 2.6, speed: 11, see: 3600, wet: 0.15, gap: [-0.75, -0.66], lamp: 0.25, expo: 1.4,
    gapCol: "#ffe2ae", haze: "#9aa7ad", cloud: "#56636d", hi: "#b9c2c2", amb: "#aab4ba", dust: "#857868" },
  { name: "Stovepipe", size: "a wide stovepipe", R: 38, wide: 1.15, snake: 0.55, turn: 1.7, speed: 14, see: 2700, wet: 0.6, gap: [0.35, -0.94], lamp: 0.8, expo: 1.55,
    gapCol: "#f3d58a", haze: "#6c7f78", cloud: "#34453f", hi: "#8fa394", amb: "#7f918a", dust: "#746655" },
  { name: "Wedge", size: "a mile wide wedge", R: 92, wide: 1.0, snake: 0.25, turn: 0.95, speed: 16, see: 2300, wet: 1, gap: [-0.95, 0.1], lamp: 1.5, expo: 2.35,
    gapCol: "#ffc08a", haze: "#4c515c", cloud: "#20252d", hi: "#676c76", amb: "#565d70", dust: "#4f463e" },
];
export function setStorm(k) {
  const s = STORMS[k]; U.uGap.value.set(s.gap[0], 0.12, s.gap[1]).normalize(); U.uGapCol.value.set(s.gapCol); U.uHaze.value.set(s.haze); U.uCloud.value.set(s.cloud); U.uCloudHi.value.set(s.hi); U.uAmb.value.set(s.amb); U.uDust.value.set(s.dust); U.uSee.value = s.see; U.uWet.value = s.wet; U.uLampOn.value = s.lamp; return s;
}
export const groundAt = (x, z) => height(x, z);
export { LAND_GLSL };
