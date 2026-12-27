// The tornado as a thing that moves: from farm to farm, across the roads, growing at first and roping out at the end.
import { clamp, damp, rng, smooth } from "./util.js";
import { farmsNear, height } from "./land.js";
import { U } from "./air.js";

export class Tornado {
  /** kind: one of STORMS. `long`: seconds until it lifts. */
  constructor(kind, x, z, head, s, long) { this.kind = kind; this.x = x; this.z = z; this.head = head; this.main = head; this.r = kind.R; this.full = kind.R; this.power = 1; this.t = 0; this.long = long; this.rand = rng(s); this.done = new Set(); this.goal = null; this.look = 0; this.y = height(x, z); }
  update(dt, live) {
    if (live) {
      this.t += dt; this.look -= dt;
      if (this.look <= 0) { // the next farm it could reach without turning back
        this.look = 1.5; if (this.goal && Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < this.r + 24) { this.done.add(this.goal.id); this.goal = null; }
        const turn = (f) => Math.abs(Math.atan2(Math.sin(Math.atan2(f.x - this.x, f.z - this.z) - this.main), Math.cos(Math.atan2(f.x - this.x, f.z - this.z) - this.main)));
        if (!this.goal || turn(this.goal) > 1.6) this.goal = farmsNear(this.x, this.z, 1150).filter((f) => !this.done.has(f.id) && turn(f) < 1.0).sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))[0] ?? null;
      }
      const want = (this.goal ? Math.atan2(this.goal.x - this.x, this.goal.z - this.z) : this.main) + 0.35 * Math.sin(this.t * 0.31) + 0.2 * Math.sin(this.t * 0.83 + 1); this.head += clamp(Math.atan2(Math.sin(want - this.head), Math.cos(want - this.head)), -1, 1) * 0.45 * dt;
      const v = this.kind.speed * (0.75 + 0.35 * Math.sin(this.t * 0.21 + 2)); this.x += Math.sin(this.head) * v * dt; this.z += Math.cos(this.head) * v * dt;
      const left = this.long - this.t; this.power = Math.min(smooth(-1, 5, this.t) * 0.35 + 0.65, smooth(-1.5, 6, left)); this.full = this.kind.R * (0.8 + 0.32 * smooth(0, this.long * 0.6, this.t) + 0.08 * Math.sin(this.t * 0.7)); this.r = this.full * (0.4 + 0.6 * this.power);
    }
    this.y = damp(this.y, height(this.x, this.z), 2, dt); U.uTor.value.set(this.x, this.y - 1, this.z, this.r); U.uShape.value.set(this.kind.wide, this.kind.snake + (1 - this.power) * 1.4, this.kind.turn, this.power); U.uLean.value.set(-Math.sin(this.head) * 85, -Math.cos(this.head) * 85);
  }
  /** Metres from its edge. */
  gap(x, z) { return Math.hypot(x - this.x, z - this.z) - this.r; }
  /** The wind at a place, metres a second: round it, and into it. */
  wind(x, z, out) { const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz) || 1, k = Math.pow(clamp((this.r + 26) / d, 0, 1), 1.15) * this.power * (52 + this.kind.R * 0.32); out.x = ((dz / d) * 0.9 - (dx / d) * 0.62) * k; out.z = ((-dx / d) * 0.9 - (dz / d) * 0.62) * k; return Math.hypot(out.x, out.z); }
}
