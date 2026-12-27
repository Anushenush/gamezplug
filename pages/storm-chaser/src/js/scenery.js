// What stands on the prairie near the camera: farms, windbreaks, power lines, and the loose things the tornado carries.
import * as THREE from "three";
import { clamp, rng } from "./util.js";
import { CELL, cellOf, farmsNear, height, trees } from "./land.js";
import { U } from "./air.js";
import { solid } from "./models.js";

const TREES = 260, POLES = 60, GAP = 48, o3 = new THREE.Object3D(), V = new THREE.Vector3();
const PARTS = [["barn", 14, 2, -Math.PI / 2], ["house", -16, 0, 0], ["silo", 23.5, 10, 0], ["windpump", -5, 22, 0.5], ["tractor", 1, -10, 0.9], ["bale", 5, 17, 0.2], ["bale", 7.4, 18, 0.5], ["bale", 6, 20.4, 0.1]];

export class Scenery {
  constructor(scene, geo) {
    this.scene = scene; this.hits = new Map(); this.down = new Map(); this.out = new Map(); this.events = [];
    this.farms = Array.from({ length: 4 }, () => { const mat = solid({ fly: true }), g = new THREE.Group(); g.visible = false; for (const [n, x, z, t] of PARTS) { const m = new THREE.Mesh(geo[n], mat); m.position.set(x, 0, z); m.rotation.y = t; m.frustumCulled = false; g.add(m); m.mat = null; } scene.add(g); return { g, mat, at: null }; });
    for (const f of this.farms) for (const m of f.g.children) { m.material = solid({ fly: true }); m.material.own = { ...m.material.own }; }
    const tm = solid({ tree: true }); this.trees = [geo.tree1, geo.tree2].map((g) => { const m = new THREE.InstancedMesh(g, tm, TREES); m.frustumCulled = false; m.count = 0; scene.add(m); return m; });
    this.poles = new THREE.InstancedMesh(geo.pole, solid({}), POLES); this.poles.frustumCulled = false; scene.add(this.poles);
    const wg = this.wg = new THREE.BufferGeometry(); this.wp = new Float32Array(POLES * 4 * 7 * 2 * 3); wg.setAttribute("position", new THREE.BufferAttribute(this.wp, 3)); this.wires = new THREE.LineSegments(wg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: "varying float vA; void main() { vec4 m = viewMatrix * vec4(position, 1.0); vA = clamp(75.0 / length(m.xyz), 0.0, 0.85); gl_Position = projectionMatrix * m; }", fragmentShader: "varying float vA; void main() { gl_FragColor = vec4(0.012, 0.014, 0.016, vA); }" })); this.wires.frustumCulled = false; this.wires.renderOrder = 7; scene.add(this.wires);
    // Loose boards and sheets that always circle it.
    const plank = new THREE.BoxGeometry(2.6, 0.06, 0.24), sheet = new THREE.BoxGeometry(1.5, 0.03, 1.1), r = rng(8); this.loose = [[plank, 90, "#4a3a2c"], [sheet, 55, "#7d8080"]].map(([g, n, c]) => {
      const k = g.attributes.position.count, C = new THREE.Color(c), col = [], rm = [], pc = []; for (let i = 0; i < k; i++) { col.push(C.r, C.g, C.b); rm.push(0.8, 0.1, 0, 1); pc.push(0, 0, 0, 0.5); } g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("aRM", new THREE.Float32BufferAttribute(rm, 4)); g.setAttribute("aPiece", new THREE.Float32BufferAttribute(pc, 4));
      const q = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) q[i] = r(); g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(q, 4)); const m = new THREE.InstancedMesh(g, solid({ orbit: true }), n), I = new THREE.Matrix4(); for (let i = 0; i < n; i++) m.setMatrixAt(i, I); m.frustumCulled = false; scene.add(m); return m; });
  }
  reset() { this.hits.clear(); this.down.clear(); this.out.clear(); this.events = []; this.key = ""; }
  /** A farm that was already hit `age` seconds ago (a shot shown again). */
  struck(id, age) { this.hits.set(id, age); }
  /** Moves what is near the camera into the few models there are, and lets the tornado take what it reaches. */
  update(eye, tor, dt, reach) {
    for (const m of [this.hits, this.out, this.down]) for (const [k, v] of m) m.set(k, v + dt);
    const F = farmsNear(eye.x, eye.z, reach * 1.3).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)).slice(0, this.farms.length);
    for (const f of farmsNear(tor.x, tor.z, tor.r + 60)) if (tor.power > 0.6 && !this.hits.has(f.id) && Math.hypot(f.x - tor.x, f.z - tor.z) < tor.r + 27) { this.hits.set(f.id, 0); this.events.push({ kind: "farm", x: f.x, z: f.z }); }
    // Keep a farm in the slot it has: its walls must not jump.
    for (const s of this.farms) if (s.at && !F.some((f) => f.id === s.at.id)) s.at = null;
    for (const f of F) if (!this.farms.some((s) => s.at?.id === f.id)) { const s = this.farms.find((q) => !q.at); if (s) { s.at = f; s.g.position.set(f.x, height(f.x, f.z), f.z); s.g.scale.set(1, 1, 1); s.g.rotation.y = f.turn > 0 ? 0 : Math.PI; s.g.updateMatrixWorld(true); for (const m of s.g.children) m.position.y = 0; } }
    for (const s of this.farms) {
      s.g.visible = Boolean(s.at); if (!s.at) continue; const age = this.hits.get(s.at.id) ?? -1;
      for (const m of s.g.children) { const own = m.material.own; own.uHit.value.x = age; if (age >= 0) { m.worldToLocal(V.set(tor.x, tor.y, tor.z)); own.uTorL.value.set(V.x, V.y, V.z, tor.r); } }
    }
    this.tick = (this.tick ?? 0) - dt; const key = Math.round(eye.x / 24) + "," + Math.round(eye.z / 24); if (key === this.key && this.tick > 0) return; this.key = key; this.tick = 0.12;
    // Trees: those the core has crossed lie down, pointing the way it threw them.
    const list = []; for (let i = cellOf(eye.x - reach); i <= cellOf(eye.x + reach); i++) for (let j = cellOf(eye.z - reach); j <= cellOf(eye.z + reach); j++) for (const t of trees(i, j)) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); if (d < reach) { t.d = d; list.push(t); } if (tor.power > 0.6 && Math.hypot(t.x - tor.x, t.z - tor.z) < tor.r * 0.95 + 5 && !this.down.has(t.id)) this.down.set(t.id, 0); }
    list.sort((a, b) => a.d - b.d); const n = [0, 0]; for (const t of list) { const k = t.kind; if (n[k] >= TREES) continue; o3.position.set(t.x, height(t.x, t.z), t.z); o3.rotation.set(this.down.has(t.id) ? 1.45 : 0, t.turn, 0, "YXZ"); o3.scale.setScalar(t.size); o3.updateMatrix(); this.trees[k].setMatrixAt(n[k]++, o3.matrix); } this.trees.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; });
    this.lines(eye, tor);
  }
  lines(eye, tor) {
    let n = 0, w = 0; const P = this.wp, wire = (a, b, x) => { const ya = height(a, this.z) + 9.1, yb = height(b, this.z) + 9.1; let px = a, py = ya; for (let k = 1; k <= 7; k++) { const t = k / 7, qx = a + (b - a) * t, qy = ya + (yb - ya) * t - 1.5 * 4 * t * (1 - t); if (w + 6 <= P.length) { P.set([px, py, this.z + x, qx, qy, this.z + x], w); w += 6; } px = qx; py = qy; } };
    for (const j of [cellOf(eye.z), cellOf(eye.z) + 1]) {
      this.z = j * CELL + 9.4; const first = Math.floor(eye.x / GAP) - POLES / 4 + 1;
      for (let k = 0; k < POLES / 2; k++) {
        const x = (first + k) * GAP + 20, id = j + ":" + (first + k); if (tor.power > 0.6 && !this.out.has(id) && Math.hypot(x - tor.x, this.z - tor.z) < tor.r * 0.95 + 9) { this.out.set(id, 0); this.events.push({ kind: "power", x, y: height(x, this.z) + 8, z: this.z }); }
        const age = this.out.get(id), lean = age === undefined ? 0 : clamp(age * 1.6, 0, 1.42); o3.position.set(x, height(x, this.z), this.z); o3.scale.setScalar(1); o3.rotation.set(lean, Math.PI / 2 + (lean ? (first + k) % 3 - 1 : 0), 0, "YXZ"); o3.updateMatrix(); this.poles.setMatrixAt(n++, o3.matrix);
        if (age === undefined && !this.out.has(j + ":" + (first + k + 1))) for (const s of [-1.12, -0.45, 0.45, 1.12]) wire(x, x + GAP, s);
      }
    }
    this.poles.count = n; this.poles.instanceMatrix.needsUpdate = true; this.wg.setDrawRange(0, w / 3); this.wg.attributes.position.needsUpdate = true;
  }
  /** Something solid at this place? Returns the way out of it. */
  bump(x, z) {
    for (const f of farmsNear(x, z, 60)) { if (this.hits.has(f.id)) continue; for (const [n, px, pz] of PARTS) { const r = { barn: 8.2, house: 6, silo: 2.9, windpump: 1.6, tractor: 2, bale: 1 }[n], bx = f.x + px * f.turn, bz = f.z + pz * f.turn, d = Math.hypot(x - bx, z - bz); if (d < r + 1.1) return { x: (x - bx) / (d || 1), z: (z - bz) / (d || 1), by: r + 1.1 - d }; } }
    for (const t of trees(cellOf(x), cellOf(z))) { if (this.down.has(t.id)) continue; const d = Math.hypot(x - t.x, z - t.z); if (d < 1.5) return { x: (x - t.x) / (d || 1), z: (z - t.z) / (d || 1), by: 1.5 - d }; }
    return null;
  }
}
