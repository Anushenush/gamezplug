// The interceptor: how it drives, and the model that shows it.
import * as THREE from "three";
import { clamp, damp, lerp } from "./util.js";
import { height, surface } from "./land.js";
import { solid } from "./models.js";
import { U } from "./air.js";

const TOP = { road: 41, dirt: 32, field: 21 }, GRIP = { road: 9, dirt: 5, field: 4 }, w = { x: 0, z: 0 };
export class Truck {
  constructor(scene, geo) {
    this.g = new THREE.Group(); this.body = new THREE.Group(); this.g.add(this.body); this.mat = solid({ mud: true }); this.own = this.mat.own; const m = new THREE.Mesh(geo.truck, this.mat); this.body.add(m);
    this.wheels = [[1, 1.95], [-1, 1.95], [1, -1.78], [-1, -1.78]].map(([s, z]) => { const a = new THREE.Group(), b = new THREE.Mesh(geo.wheel, this.mat); a.position.set(s * 0.88, 0.5, z); a.rotation.y = s > 0 ? 0 : Math.PI; a.add(b); this.g.add(a); return { a, b, s, front: z > 0 }; });
    this.g.traverse((o) => { o.frustumCulled = false; }); scene.add(this.g); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, "YXZ"); this.place(0, 0, 0);
  }
  place(x, z, yaw, v = 0) { Object.assign(this, { x, z, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v, v, steer: 0, spin: 0, roll: 0, pitch: 0, rv: 0, pv: 0, lift: 0, armour: 100, mud: 0.15, slide: 0, on: "road", jolt: 0, held: false }); this.y = height(x, z); this.show(0.016, 0); }
  /** inp: x (right 1, left -1), gas 0 to 1, brake 0 to 1. */
  update(dt, inp, tor, world) {
    this.on = surface(this.x, this.z); const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let f = this.vx * s + this.vz * c, side = this.vx * -c + this.vz * s; const top = TOP[this.on], grip = GRIP[this.on] * (1 - 0.3 * U.uWet.value);
    const gas = inp.gas * 11.5 * clamp(1 - f / top, -0.8, 1); f += (gas - (inp.brake ? (f > 0.4 ? 17 : f > -7 ? 6 : 0) : 0)) * dt; if (!inp.gas && !inp.brake) f -= Math.sign(f) * Math.min(Math.abs(f), 2.2 * dt); if (f > top) f = damp(f, top, 1.3, dt);
    this.steer = damp(this.steer, inp.x, 7, dt); const rate = this.steer * (1.15 - 0.62 * clamp(Math.abs(f) / 40, 0, 1)) * clamp(f / 7, -1, 1); this.yaw -= rate * dt; const was = side; side *= Math.exp(-grip * dt * (Math.abs(f) > 8 && inp.brake && Math.abs(this.steer) > 0.6 ? 0.35 : 1));
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw); this.vx = s2 * f - c2 * side; this.vz = c2 * f + s2 * side; this.slide = Math.abs(side); this.f = f;
    // Wind shoves the truck, more the nearer it is, less when it stands still on its skirts.
    const wind = this.wind = tor.wind(this.x, this.z, w), k = Math.max(0, wind - 17) * 0.0075 * (Math.abs(f) < 2 ? 0.35 : 1); this.vx += w.x * k * dt * 3.2; this.vz += w.z * k * dt * 3.2;
    this.x += this.vx * dt; this.z += this.vz * dt; this.v = Math.hypot(this.vx, this.vz); const b = world.bump(this.x, this.z); this.crash = 0; if (b) { this.x += b.x * b.by; this.z += b.z * b.by; const h = -(this.vx * b.x + this.vz * b.z); if (h > 0) { this.vx += b.x * h * 1.35; this.vz += b.z * h * 1.35; this.crash = h; this.pv -= h * 0.06; } }
    const rough = this.on === "field" ? 1 : this.on === "dirt" ? 0.45 : 0.08; this.jolt = rough * clamp(this.v / 16, 0, 1.4); this.mud = clamp(this.mud + (rough * this.v * 0.0011 - (this.on === "road" ? 0.004 * U.uWet.value : 0)) * dt, 0, 1);
    const t = performance.now() / 1000; this.pv += ((inp.brake && f > 1 ? 0.035 : 0) - gas * 0.0022 - this.pitch) * 60 * dt + (Math.random() - 0.5) * this.jolt * 1.6 * dt * 10 * 0.2; this.rv += (clamp(rate * f * 0.0052, -0.09, 0.09) + (w.x * -c2 + w.z * s2) * 0.0009 - this.roll) * 55 * dt + (Math.random() - 0.5) * (this.jolt * 1.4 + Math.max(0, wind - 24) * 0.03) * dt * 2.4; this.pv *= Math.exp(-6 * dt); this.rv *= Math.exp(-5 * dt); this.pitch = clamp(this.pitch + this.pv * dt, -0.12, 0.12); this.roll = clamp(this.roll + this.rv * dt, -0.16, 0.16); this.lift = rough * 0.03 * Math.sin(t * 17) * clamp(this.v / 14, 0, 1);
    this.y = damp(this.y, height(this.x, this.z), 14, dt); this.show(dt, inp.brake);
  }
  show(dt, brake) {
    const h = (a, b) => height(this.x + a, this.z + b), s = Math.sin(this.yaw), c = Math.cos(this.yaw), up = Math.atan2(h(s * 1.9, c * 1.9) - h(-s * 1.9, -c * 1.9), 3.8), tilt = Math.atan2(h(c * 0.9, -s * 0.9) - h(-c * 0.9, s * 0.9), 1.8);
    this.g.position.set(this.x, this.y, this.z); this.e.set(-up, this.yaw, tilt, "YXZ"); this.g.quaternion.setFromEuler(this.e); this.body.position.y = this.lift; this.body.rotation.set(this.pitch, 0, this.roll);
    this.spin += (this.f ?? 0) * dt / 0.52; for (const w of this.wheels) { w.a.rotation.y = (w.s > 0 ? 0 : Math.PI) + (w.front ? -this.steer * 0.5 : 0); w.b.rotation.x = this.spin * w.s; }
    this.own.uMud.value = this.mud; this.own.uBrake.value = damp(this.own.uBrake.value, brake ? 1 : 0, 18, dt || 1); this.lamps();
  }
  /** Thrown: the truck as a thing in the air (game.js moves it). */
  toss(x, y, z, a, b, c) { this.x = x; this.z = z; this.g.position.set(x, y, z); this.e.set(a, b, c, "YXZ"); this.g.quaternion.setFromEuler(this.e); U.uTruck.value.w = 0; this.lamps(true); }
  lamps(air) { const L = U.uLamp.value.set(0, 1.0, 2.9).applyMatrix4(this.g.matrixWorld.compose(this.g.position, this.g.quaternion, this.g.scale)); U.uLampDir.value.set(0, -0.085, 1).applyQuaternion(this.g.quaternion).normalize(); if (!air) U.uTruck.value.set(this.x, this.z, this.yaw, 1); return L; }
}
export const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
export { lerp };
