// The ground under the storm: fields, roads and ditches painted by one shader, and wheat and grass that stand up near
// the camera and lean the way the wind blows.
import * as THREE from "three";
import { rng } from "./util.js";
import { LAND_GLSL, CELL, ROAD, DIRT } from "./land.js";
import { AIR_GLSL, U } from "./air.js";

const PAINT = /* glsl */ `
  // The wind near the tornado, for things that lean: round it and into it, plus the storm's own.
  vec2 windAt(vec2 p) { vec2 q = p - uTor.xz; float r = length(q) + 1.0, k = pow(clamp((uTor.w + 30.0) / r, 0.0, 1.0), 0.9) * uShape.w; q /= r; return vec2(q.y, -q.x) * k * 1.5 - q * k * 1.1 + uWind.xz * 0.012; }
  float gust(vec2 p) { vec2 w = normalize(windAt(p) + vec2(0.05, 0.02)); return texture2D(uNoise, p / 95.0 - w * uTime * 0.16).r; }
  vec3 cropCol(float k, float n, float g) { vec3 c = k < 0.5 ? mix(vec3(0.43, 0.30, 0.115), vec3(0.62, 0.475, 0.21), g) : k < 1.5 ? mix(vec3(0.115, 0.15, 0.045), vec3(0.24, 0.25, 0.095), g) : mix(vec3(0.05, 0.11, 0.028), vec3(0.10, 0.20, 0.05), g); return c * (0.72 + 0.56 * n); }
`;
export class Ground {
  constructor(scene) {
    const n = 150, p = [], idx = [], warp = (u) => Math.sign(u) * (Math.abs(u) * 60 + Math.pow(Math.abs(u), 4) * 5200);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push(warp((i / n) * 2 - 1), 0, warp((j / n) * 2 - 1));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U,
      vertexShader: `${LAND_GLSL} varying vec3 vP; void main() { vec3 p = position + vec3(cameraPosition.x, 0.0, cameraPosition.z); p.y = landH(p.xz); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec3 vP; ${AIR_GLSL} ${LAND_GLSL} ${PAINT}
      void main() {
        vec2 p = vP.xz; ivec2 c = cellAt(p); vec2 rd = roadD(p); float dist = distance(vP, cameraPosition), k = fieldAt(c), nearK = exp(-dist / 60.0);
        vec4 n1 = texture2D(uNoise, p / 210.0), n2 = texture2D(uNoise, p / 23.0), n3 = texture2D(uNoise, p / 3.7); vec3 N = landN(p); float g = gust(p), wet = 0.0;
        vec3 col; vec2 in_ = fract(p / ${CELL}.0) * ${CELL}.0; float along = cellHash(c, 8) < 0.5 ? p.x : p.y;
        float rows = 0.5 + 0.5 * sin(along * 2.1), rowK = exp(-dist / 130.0);
        if (k < 0.5) { col = cropCol(k, n1.r * 0.6 + n2.r * 0.4, g) * 0.92; float tram = smoothstep(0.55, 0.2, abs(abs(mod(along, 27.0) - 13.5) - 1.0)); col *= 1.0 - 0.42 * tram * exp(-dist / 500.0); col *= mix(1.0, 0.42 + 0.5 * n3.b, nearK); }
        else if (k < 1.5) { col = cropCol(k, n1.r * 0.5 + n2.g * 0.7, g * 0.6 + n2.r * 0.4); col *= mix(1.0, 0.6 + 0.7 * n3.b, nearK); }
        else if (k < 2.5) { vec3 soil = vec3(0.115, 0.075, 0.048) * (0.7 + 0.6 * n2.r); col = mix(cropCol(k, n1.r, g), mix(soil, cropCol(k, n1.r, g) * 1.15, smoothstep(0.25, 0.7, rows + (n3.b - 0.5) * 0.5)), rowK); }
        else { col = vec3(0.15, 0.095, 0.06) * (0.55 + 0.5 * n1.r + 0.45 * n2.g) * mix(1.0, 0.62 + 0.7 * rows * (0.6 + 0.8 * n3.b), rowK); wet = 0.3 * n1.g; }
        // Farm yards, and the rough grass along every road and field's edge.
        float yard = yardAt(p, c), verge = 1.0 - smoothstep(9.0, 13.0, min(rd.x, rd.y) + (n2.r - 0.5) * 5.0); vec3 grass = cropCol(1.0, n2.r * 0.6 + n1.r * 0.4, n2.g) * mix(1.0, 0.6 + 0.7 * n3.b, nearK);
        col = mix(col, mix(grass, vec3(0.27, 0.215, 0.155) * (0.7 + 0.6 * n3.r), smoothstep(0.45, 0.62, n2.r + yard * 0.12)), yard); col = mix(col, grass, verge);
        float ditch = smoothstep(2.4, 0.0, abs(min(rd.x + 1.0, rd.y) - 8.6)); col *= 1.0 - 0.4 * ditch;
        // The dirt road: two pale tracks and a crown of gravel.
        float e = (n2.b - 0.5) * 0.9, dirt = 1.0 - smoothstep(${DIRT} - 0.4, ${DIRT} + 0.5, rd.x + e), tr = smoothstep(0.75, 0.25, abs(rd.x - 1.15 + (n1.r - 0.5) * 0.5));
        vec3 dc = mix(vec3(0.30, 0.235, 0.165), vec3(0.40, 0.33, 0.245), tr) * (0.62 + 0.55 * n3.r + 0.25 * n3.b) * (1.0 - 0.45 * uWet); float pud = smoothstep(0.60, 0.68, n2.r + tr * 0.09) * smoothstep(0.2, 0.7, uWet); col = mix(col, dc, dirt); wet = mix(wet, 0.25 * uWet + 0.75 * pud, dirt);
        // The paved road: worn lanes, patches of tar, a dashed yellow line, white edges, and water in the wheel tracks.
        float pave = 1.0 - smoothstep(${ROAD} - 0.12, ${ROAD} + 0.2, rd.y + e * 0.35), lane = smoothstep(0.7, 0.2, abs(abs(rd.y - 2.0) - 0.85)); vec4 a1 = texture2D(uNoise, p / vec2(41.0, 9.0)), a2 = texture2D(uNoise, p / 1.3);
        vec3 ac = vec3(0.105, 0.107, 0.112) * (0.72 + 0.4 * a1.r + 0.45 * (a2.b - 0.5) * nearK + 0.10 * lane); float crack = smoothstep(0.045, 0.0, abs(a1.r - 0.5)) * smoothstep(0.5, 0.75, n1.g); ac *= 1.0 - 0.55 * crack;
        float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, a2.r + 0.25), dash = step(fract(p.x / 12.0), 0.3) * smoothstep(0.12, 0.05, rd.y), edgeL = smoothstep(0.1, 0.04, abs(rd.y - 3.62)), aa = exp(-dist / 260.0) + 0.12;
        ac = mix(ac, vec3(0.62, 0.40, 0.055), dash * worn * min(1.0, aa)); ac = mix(ac, vec3(0.55), edgeL * worn * 0.8 * min(1.0, aa)); float cross_ = 1.0 - smoothstep(5.0, 8.0, rd.x); ac = mix(ac, dc * 0.8, cross_ * 0.35 * n2.r * 2.0 * step(0.45, n3.r));
        col = mix(col, ac, pave); wet = mix(wet, uWet * (0.42 + 0.58 * smoothstep(0.42, 0.62, a1.r + lane * 0.16)), pave);
        // Light: the whole sky, a little from the bright side, and what the truck keeps off the ground.
        vec3 L = normalize(vec3(uGap.x, 0.42, uGap.z)); float sun = max(0.0, dot(N, L)); vec2 td = p - uTruck.xy; float cy = cos(uTruck.z), sy = sin(uTruck.z); vec2 tl = vec2(td.x * cy - td.y * sy, td.x * sy + td.y * cy);
        float under = uTruck.w * smoothstep(1.35, 0.1, length(max(abs(tl) - vec2(0.72, 2.35), 0.0))), ls = dot(td, -L.xz) ; float shade = uTruck.w * smoothstep(2.6, 0.8, abs(dot(td, vec2(-L.z, L.x)) / length(L.xz))) * smoothstep(0.0, 1.0, ls) * smoothstep(8.0, 2.0, ls);
        vec3 light = uAmb * (0.95 - 0.5 * exp(-pow(length(p - uTor.xz) / 700.0, 2.0))) * (1.0 - 0.82 * under) + uGapCol * sun * 0.62 * (1.0 - 0.75 * shade) * (1.0 - under);
        col = col * (1.0 - 0.38 * wet) * light + col * sparks(vP, N) * 1.4;
        vec3 v = normalize(vP - cameraPosition), r = reflect(v, normalize(N + vec3(n3.b - 0.5, 0.0, a2.b - 0.5) * 0.05 * (1.0 - wet * 0.7))); float fr = 0.025 + 0.975 * pow(1.0 - max(0.0, dot(-v, N)), 5.0);
        r.y = max(r.y, 0.01); vec3 up = mix(horizon(r), uCloud * 0.7, smoothstep(0.03, 0.4, r.y)); col = mix(col, up * (1.0 - 0.6 * under), wet * fr * 0.85);
        col += vec3(1.0, 0.05, 0.02) * wet * uLampOn * 0.035 * exp(-length(tl - vec2(0.0, -4.6)) * 0.7) * uTruck.w;
        // Dust drawn along the ground into the tornado.
        vec2 w = windAt(p); float str = length(w); float veil = smoothstep(0.35, 1.2, str) * smoothstep(0.42, 0.75, texture2D(uNoise, p / 60.0 - normalize(w + 1e-4) * uTime * 0.55).r) * 0.55; col = mix(col, uDust * (uAmb * 0.8 + uGapCol * 0.25), veil * (1.0 - uWet * 0.35));
        gl_FragColor = vec4(haze(col, vP), 1.0);
      }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh); this.scene = scene;
  }
  /** `n` clumps of blades in a square `size` metres wide that moves with the camera. */
  plant(n, size) {
    if (this.crop) { this.scene.remove(this.crop); this.crop.geometry.dispose(); }
    if (!n) { this.crop = null; return; }
    const r = rng(3), p = [], b = [], idx = [];
    for (let k = 0; k < 5; k++) { const a = k * 1.9 + r(), x = (r() - 0.5) * 0.42, z = (r() - 0.5) * 0.42, h = 0.75 + r() * 0.35, w = 0.011 + r() * 0.006, o = p.length / 3, c = Math.cos(a), s = Math.sin(a); for (const [y, q] of [[0, 1], [0.55, 0.9], [0.8, 1.7]]) for (const e of [-1, 1]) { p.push(x + c * w * q * e, y * h, z + s * w * q * e); b.push(h, r()); } p.push(x, h, z); b.push(h, 0.5); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4, o + 4, o + 5, o + 6); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.instanceCount = n; const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = r(); g.setAttribute("aAt", new THREE.InstancedBufferAttribute(s, 4));
    this.crop = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uPatch: { value: size } },
      vertexShader: `attribute vec4 aAt; uniform float uPatch; varying vec3 vC, vP; varying float vH; ${AIR_GLSL} ${LAND_GLSL} ${PAINT}
      void main() {
        vec2 eye = cameraPosition.xz + vec2(viewMatrix[0][2], viewMatrix[2][2]) * -uPatch * 0.36, p = mod(aAt.xy * uPatch - eye, uPatch) - uPatch * 0.5 + eye; ivec2 c = cellAt(p); vec2 rd = roadD(p); float k = fieldAt(c), m = min(rd.x, rd.y), ver = 1.0 - smoothstep(9.5, 11.5, m), yard = yardAt(p, c);
        float hgt = k < 0.5 ? 0.92 : k < 1.5 ? 0.42 : 0.0; hgt = mix(hgt, 0.5, max(ver, yard * 0.6)); hgt *= smoothstep(4.3, 6.2, rd.y) * smoothstep(3.3, 4.6, rd.x) * (1.0 - 0.8 * smoothstep(0.3, 0.8, yard)); hgt *= 0.7 + 0.6 * aAt.z; float isW = (k < 0.5 && ver < 0.5 && yard < 0.3) ? 1.0 : 0.0;
        vec2 td = p - uTruck.xy; float cy = cos(uTruck.z), sy = sin(uTruck.z); vec2 tl = vec2(td.x * cy - td.y * sy, td.x * sy + td.y * cy); hgt *= mix(1.0, smoothstep(0.0, 0.5, max(abs(tl.x) - 1.05, abs(tl.y) - 2.9)), uTruck.w);
        float edge = 1.0 - smoothstep(0.36, 0.5, length(p - eye) / uPatch); hgt *= edge; if (hgt < 0.04) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        float an = aAt.w * 6.283, y = position.y; vec2 q = mat2(cos(an), sin(an), -sin(an), cos(an)) * position.xz; vec2 w = windAt(p); float g = gust(p), str = min(1.5, length(w)); vec2 lean = normalize(w + 1e-4) * (0.15 + str * 0.95) * (0.35 + g) + 0.06 * vec2(sin(uTime * 7.0 + aAt.z * 40.0), cos(uTime * 6.1 + aAt.w * 40.0)) * (0.4 + str);
        float up = y * hgt; vec3 P = vec3(p.x + q.x, 0.0, p.y + q.y); float bend = min(1.25, length(lean)) * y; P.xz += normalize(lean) * sin(bend) * up; P.y = landH(p) + cos(bend) * up;
        vec3 cc = isW > 0.5 ? cropCol(0.0, 0.35 + 0.5 * aAt.z, g) * mix(vec3(0.42, 0.42, 0.36), vec3(1.28, 1.2, 1.12), smoothstep(0.1, 0.85, y)) : cropCol(k > 1.5 ? 2.0 : 1.0, 0.3 + 0.6 * aAt.z, 0.3 + 0.6 * aAt.w) * mix(0.4, 1.35, y);
        vec3 L = normalize(vec3(uGap.x, 0.42, uGap.z)), v = normalize(P - cameraPosition); float through = pow(max(0.0, dot(v.xz, L.xz)), 3.0) * y;
        vC = haze(cc * (uAmb * (0.95 - 0.5 * exp(-pow(length(p - uTor.xz) / 700.0, 2.0))) + uGapCol * (0.40 + 1.0 * through)) + cc * sparks(P, vec3(0.0, 1.0, 0.0)) * 1.5, P); gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
      }`,
      fragmentShader: "varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }" }));
    this.crop.frustumCulled = false; this.crop.renderOrder = 1; this.scene.add(this.crop);
  }
}
