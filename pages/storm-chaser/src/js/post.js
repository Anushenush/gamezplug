// Loose particles, rain and dust streaming by, lightning, and the finished picture: bloom, water on the lens, a film look.
import * as THREE from "three";
import { AIR_GLSL, U } from "./air.js";

export class Particles {
  constructor(scene, max, glow) {
    this.max = max; this.at = 0; this.p = Array.from({ length: max }, () => ({ life: 0 })); this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); const g = this.g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4)); g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1)); this.h = { value: 800 };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uH: this.h }, transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: "attribute vec4 aCol; attribute float aSize; varying vec4 vC; varying vec3 vP; varying float vR; uniform float uH; void main() { vC = aCol; vP = position; vR = fract(position.x * 0.13 + aSize) * 6.28; vec4 m = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; float d = max(0.1, -m.z); gl_PointSize = min(uH * 0.7, aSize * uH / d); vC.a *= smoothstep(0.6, 4.0, d); }",
      fragmentShader: `varying vec4 vC; varying vec3 vP; varying float vR; ${AIR_GLSL} void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0, a = smoothstep(1.0, 0.0, r); ${glow ? "gl_FragColor = vec4(vC.rgb, vC.a * a * a);" : "float n = texture2D(uNoise, mat2(cos(vR), sin(vR), -sin(vR), cos(vR)) * q * 0.35 + vR).r; a *= smoothstep(0.25, 0.75, n + a * 0.45); gl_FragColor = vec4(haze(vC.rgb * (uAmb * 0.85 + uGapCol * 0.3 + sparks(vP, vec3(0.0, 1.0, 0.0)) * 0.6), vP), vC.a * a);"} }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, size, life, c, a = 1, o = {}) { const p = this.p[this.at]; this.at = (this.at + 1) % this.max; Object.assign(p, { x, y, z, vx, vy, vz, size, life, max: life, c, a, grow: 0, drag: 0, fall: 0, wind: 0 }, o); }
  update(dt, h, wx = 0, wz = 0) {
    this.h.value = h; for (let i = 0; i < this.max; i++) {
      const p = this.p[i]; if (p.life <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; } p.life -= dt; const f = Math.exp(-p.drag * dt); p.vx = p.vx * f + wx * p.wind * dt; p.vy = p.vy * f - p.fall * dt; p.vz = p.vz * f + wz * p.wind * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; const t = Math.max(0, p.life / p.max); this.col.set(p.c, i * 4); this.col[i * 4 + 3] = p.a * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 10); this.size[i] = p.size;
    }
    for (const k of ["position", "aCol", "aSize"]) this.g.attributes[k].needsUpdate = true;
  }
  clear() { for (const p of this.p) p.life = 0; }
}

/** Drops or chaff in a box round the camera, each drawn as the streak it leaves while the shutter is open. */
export class Streaks {
  constructor(scene, n, size, colour, box) {
    const s = new Float32Array(n * 12), e = new Float32Array(n * 8), idx = []; for (let i = 0; i < n; i++) { const q = [Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 4; k++) { s.set(q, (i * 4 + k) * 3); e.set([k >> 1, (k & 1) * 2 - 1], (i * 4 + k) * 2); } const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(s, 3)); g.setAttribute("aEnd", new THREE.BufferAttribute(e, 2)); g.setIndex(idx); this.n = n; this.u = { ...U, uVel: { value: new THREE.Vector3() }, uMove: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uSize: { value: size }, uCol: { value: new THREE.Color(colour) }, uBox: { value: new THREE.Vector3(...box) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 aEnd; uniform vec3 uVel, uDrift, uBox; uniform float uAmt, uSize; varying float vA; void main() { vec3 p = mod(position * uBox - cameraPosition + uDrift, uBox) - uBox * 0.5 + cameraPosition; vec3 tail = uVel * 0.02; vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + tail, 1.0), m = mix(a, b, aEnd.x); vec2 d = normalize(b.xy / max(0.2, -b.z) - a.xy / max(0.2, -a.z) + vec2(1e-5)); m.xy += vec2(-d.y, d.x) * aEnd.y * uSize * (0.6 + position.x);
        float dist = -m.z; vA = uAmt * smoothstep(1.0, 4.0, dist) * smoothstep(0.5, 0.25, length((p - cameraPosition) / uBox)) * (0.4 + 0.6 * position.y); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; ${AIR_GLSL} void main() { gl_FragColor = vec4(uCol * (uAmb * 1.1 + uGapCol * 0.35 + vec3(0.6, 0.7, 1.0) * uFlash), vA); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; scene.add(this.mesh);
  }
  update(dt, vel, cam, amt, share = 1) { this.u.uVel.value.copy(vel).sub(cam); this.u.uDrift.value.addScaledVector(vel, dt); this.u.uAmt.value = amt; this.mesh.visible = amt > 0.01; this.g.setDrawRange(0, Math.floor(this.n * share) * 6); }
}

/** A stroke of lightning: a crooked, branching ribbon that burns out in a third of a second. */
export class Bolt {
  constructor(scene) { this.pos = new Float32Array(420 * 9 * 2); this.side = new Float32Array(420 * 6); const g = this.g = new THREE.BufferGeometry(); this.at = new Float32Array(420 * 6 * 3); this.to = new Float32Array(420 * 6 * 3); this.e = new Float32Array(420 * 6 * 2); g.setAttribute("position", new THREE.BufferAttribute(this.at, 3)); g.setAttribute("aTo", new THREE.BufferAttribute(this.to, 3)); g.setAttribute("aE", new THREE.BufferAttribute(this.e, 2)); this.u = { uOn: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: "attribute vec3 aTo; attribute vec2 aE; varying float vS; void main() { vec4 a = viewMatrix * vec4(position, 1.0), b = viewMatrix * vec4(aTo, 1.0); vec2 d = normalize(b.xy / b.z - a.xy / a.z + 1e-6); a.xy += vec2(-d.y, d.x) * aE.x * aE.y * (1.0 + length(a.xyz) * 0.0022); vS = aE.x; gl_Position = projectionMatrix * a; }", fragmentShader: "uniform float uOn; varying float vS; void main() { float k = 1.0 - abs(vS); gl_FragColor = vec4(vec3(0.72, 0.8, 1.0) * uOn * (k * k * 9.0 + 0.6 * k), 1.0); }" })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7; scene.add(this.mesh); }
  strike(x, y0, z, y1) {
    let n = 0; const seg = (a, b, w) => { if (n >= 420) return; const o = n++ * 6, put = (k, p, q, s) => { this.at.set(p, (o + k) * 3); this.to.set(q, (o + k) * 3); this.e.set([s, w], (o + k) * 2); }, c = [b[0] * 2 - a[0], b[1] * 2 - a[1], b[2] * 2 - a[2]]; put(0, a, b, -1); put(1, a, b, 1); put(2, b, c, -1); put(3, a, b, 1); put(4, b, c, 1); put(5, b, c, -1); };
    const run = (x, y, z, w, dx, dz, d) => { while (y > y0 && n < 410) { const s = 9 + Math.random() * 16, a = [x, y, z]; x += dx * s + (Math.random() - 0.5) * s * 1.5; z += dz * s + (Math.random() - 0.5) * s * 1.5; y = Math.max(y0, y - s * (0.5 + Math.random() * 0.7)); seg(a, [x, y, z], w); if (d < 2 && Math.random() < 0.13) run(x, y, z, w * 0.45, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, d + 1); if (d > 0 && Math.random() < 0.06) return; } };
    run(x, y1, z, 1.3, 0, 0, 0); this.g.setDrawRange(0, n * 6); for (const k of ["position", "aTo", "aE"]) this.g.attributes[k].needsUpdate = true; this.t = 0; this.mesh.visible = true;
  }
  update(dt, calm) { if (!this.mesh.visible) return 0; this.t += dt; const t = this.t, on = Math.max(0, Math.exp(-t * 11) + (t > 0.13 ? 0.7 * Math.exp(-(t - 0.13) * 9) : 0)); this.u.uOn.value = on * 2.2; if (t > 0.65) this.mesh.visible = false; return on * (calm ? 0.25 : 1); }
}

const VS = "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }", N = (v = null) => ({ value: v });
export class Post {
  constructor(r) {
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: "varying vec2 vUv;\n" + fs, uniforms: u, depthTest: false, depthWrite: false });
    this.bright = mat("uniform sampler2D t; uniform vec2 p; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) c += min(texture2D(t, vUv + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * p).rgb, vec3(9.0)); c *= 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.85, 2.0, l), 1.0); }", { t: N(), p: N(new THREE.Vector2()) });
    this.blur = mat("uniform sampler2D t; uniform vec2 p; void main() { vec4 c = texture2D(t, vUv) * 0.227; c += (texture2D(t, vUv + p * 1.385) + texture2D(t, vUv - p * 1.385)) * 0.316 + (texture2D(t, vUv + p * 3.231) + texture2D(t, vUv - p * 3.231)) * 0.0703; gl_FragColor = c; }", { t: N(), p: N(new THREE.Vector2()) });
    this.u = { t: N(), b1: N(), b2: N(), uNoise: U.uNoise, uExpo: N(1), uTime: U.uTime, uWater: N(0), uAsp: N(1), uTape: N(0), uHurt: N(0), uFade: N(0), uPx: N(new THREE.Vector2()), uWarm: N(new THREE.Vector3(1, 1, 1)) };
    this.final = mat(`uniform sampler2D t, b1, b2, uNoise; uniform float uExpo, uTime, uWater, uAsp, uTape, uHurt, uFade; uniform vec2 uPx; uniform vec3 uWarm;
      vec3 aces(vec3 x) { mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), b = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); x = a * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); return clamp(b * x, 0.0, 1.0); }
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      // Drops on the glass: each cell of a grid may hold one; it bends the picture like a small lens and dries up.
      vec3 drops(vec2 uv, float s, float k) { vec2 g = uv * vec2(uAsp, 1.0) * s, c = floor(g), f = fract(g) - 0.5; float n = h(c + k), life = fract(n * 7.0 + uTime * (0.05 + 0.10 * h(c + 3.1))), run = step(0.86, n) * life * life * 0.5; vec2 o = (vec2(h(c + 1.7), h(c + 9.2)) - 0.5) * 0.55; o.y -= run; vec2 d = f - o; d.y *= 0.82; float r = (0.05 + 0.19 * h(c + 5.5)) * smoothstep(1.0, 0.75, life) * smoothstep(0.0, 0.05, life) * step(1.0 - uWater, n * 0.98 + 0.02); if (r < 0.012) return vec3(0.0); float m = 1.0 - smoothstep(r * 0.72, r, length(d)); return vec3(d / max(r, 0.01) * m, m); }
      void main() {
        vec2 uv = vUv; if (uTape > 0.001) { float l = floor(uv.y * 90.0); uv.x += (h(vec2(l, floor(uTime * 24.0))) - 0.5) * 0.14 * uTape * step(0.72, h(vec2(floor(uv.y * 14.0), floor(uTime * 13.0)))); }
        float wet = 0.0, rim = 0.0; if (uWater > 0.01) { vec3 a = drops(uv, 7.0, 0.0), b = drops(uv + 0.37, 15.0, 4.0); vec3 q = a.z > 0.01 ? a : b; uv -= q.xy * 0.045 * q.z; wet = q.z; rim = q.z * (dot(q.xy, vec2(0.3, 0.8))); }
        float ca = 0.0011 + 0.012 * uTape; vec2 dir = (uv - 0.5) * ca; vec3 c = vec3(texture2D(t, uv + dir).r, texture2D(t, uv).g, texture2D(t, uv - dir).b);
        vec3 nb = texture2D(t, uv + uPx).rgb + texture2D(t, uv - uPx).rgb + texture2D(t, uv + vec2(uPx.x, -uPx.y)).rgb + texture2D(t, uv - vec2(uPx.x, -uPx.y)).rgb; c = max(vec3(0.0), c + clamp((c - nb * 0.25) * 0.38, -0.12, 0.12));
        c += texture2D(b1, uv).rgb * 0.34 + texture2D(b2, uv).rgb * 0.42; c *= 1.0 + rim * 0.3; c = aces(c * uExpo * uWarm); c = pow(c, vec3(1.0 / 2.2)); float g = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(g), c, 0.94); c = mix(c, c * c * (3.0 - 2.0 * c), 0.42); c = mix(c * vec3(0.95, 1.0, 1.03), c, smoothstep(0.0, 0.5, g));
        vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.72; c = mix(c, vec3(0.75, 0.05, 0.02), uHurt * smoothstep(0.12, 0.6, dot(v, v) * 1.7)); c += (h(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (0.034 + 0.4 * uTape); gl_FragColor = vec4(c * (1.0 - uFade), 1.0);
      }`, this.u);
  }
  resize(w, h, q) { for (const t of this.rt ?? []) t.dispose(); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, W = Math.max(8, w >> 2), H = Math.max(8, h >> 2), mk = (a, b) => new THREE.WebGLRenderTarget(a, b, o); this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: q.msaa }); this.a = mk(W, H); this.b = mk(W, H); this.c = mk(W >> 1, H >> 1); this.d = mk(W >> 1, H >> 1); this.rt = [this.main, this.a, this.b, this.c, this.d]; this.u.uAsp.value = w / h; this.u.uPx.value.set(1 / w, 1 / h); }
  pass(m, from, to, x, y) { if (from) { m.uniforms.t.value = from.texture; m.uniforms.p?.value.set(x, y); } this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene, cam) {
    const { a, b, c, d, main } = this; this.r.setRenderTarget(main); this.r.render(scene, cam); this.pass(this.bright, main, a, 1 / main.width, 1 / main.height); const bl = (f, t, x, y) => this.pass(this.blur, f, t, x / t.width, y / t.height);
    bl(a, b, 1, 0); bl(b, a, 0, 1); bl(a, c, 1.6, 0); bl(c, d, 0, 1.6); bl(d, c, 3, 0); bl(c, d, 0, 3); this.u.b1.value = a.texture; this.u.b2.value = d.texture; this.pass(this.final, main, null);
  }
}
