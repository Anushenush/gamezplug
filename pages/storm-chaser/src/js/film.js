// The film of a chase, and the report the news makes of it. While you drive, ten times a second, it is written down where
// everything is; the report plays those numbers again through the camera, cut to the best moments, with a reporter.
import * as THREE from "three";
import { clamp, damp, lerp } from "./util.js";
import { height } from "./land.js";
import { solid } from "./models.js";

export const REPORTER = "Gale Winters";
const X = 1, Y = 2, Z = 3, YAW = 4, V = 5, TX = 9, TZ = 10, R = 11, POWER = 12, AGE = 13, HEAD = 14, GAP = 15, SPIN = 16, ON = 19, AIR = 20;
export class Film {
  constructor() { this.s = []; this.e = []; this.t = 0; this.due = 0; }
  take(dt, T, tor, on, spin) { this.t += dt; if (this.t < this.due) return; this.due = this.t + 0.1; this.s.push([this.t, T.x, T.y, T.z, T.yaw, T.v, T.steer, T.pitch, T.roll, tor.x, tor.z, tor.r, tor.power, tor.t, tor.head, tor.gap(T.x, T.z), ...(spin ?? [0, T.yaw, 0]), on ? 1 : 0, spin ? 1 : 0]); }
  mark(kind, x, z) { this.e.push({ kind, x, z, t: this.t }); }
  /** The chase is over: what the storm broke, and when. */
  close(world) { this.broke = ["hits", "out", "down"].map((k) => [k, [...world[k]].map(([id, age]) => [id, this.t - age])]); }
  seek(world, t) { world.reset(); for (const [k, list] of this.broke) for (const [id, at] of list) if (at <= t) world[k].set(id, t - at); }
  at(t) { const s = this.s, i = clamp(Math.floor(t / 0.1), 0, s.length - 1); let a = i; while (a > 0 && s[a][0] > t) a--; while (a < s.length - 2 && s[a + 1][0] <= t) a++; const p = s[a], q = s[Math.min(a + 1, s.length - 1)], k = q === p ? 0 : clamp((t - p[0]) / (q[0] - p[0]), 0, 1); return p.map((v, j) => (j >= ON ? v : lerp(v, q[j], k))); }
  /** Puts the truck, and the tornado of another moment if asked, where they were. */
  put(T, tor, t, late = t) {
    const a = this.at(t), b = late === t ? a : this.at(late); tor.x = b[TX]; tor.z = b[TZ]; tor.r = tor.full = b[R]; tor.power = b[POWER]; tor.t = b[AGE]; tor.head = b[HEAD];
    if (a[AIR]) { T.toss(a[X], a[Y], a[Z], a[SPIN], a[SPIN + 1], a[SPIN + 2]); T.y = a[Y]; const dx = a[X] - tor.x, dz = a[Z] - tor.z; return { a: Math.atan2(dz, dx), r: Math.hypot(dx, dz), y: a[Y] }; }
    Object.assign(T, { x: a[X], y: a[Y], z: a[Z], yaw: a[YAW], v: a[V], f: a[V], steer: a[6], pitch: a[7], roll: a[8], vx: Math.sin(a[YAW]) * a[V], vz: Math.cos(a[YAW]) * a[V] }); return null;
  }
  /** The report: two pieces to camera, and between them the best of the film in the order it happened. */
  report(p, rand, serious) {
    const s = this.s, any = (l) => l[Math.floor(rand() * l.length)], filmed = s.filter((q) => q[ON]), land = s.filter((q) => !q[AIR]), from = filmed.length > 20 ? filmed : land, pick = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a), list[0]), g = (t) => Math.max(5, Math.round(this.at(t)[GAP] / 5) * 5);
    const cuts = [], add = (kind, prio, t, before, len, rate = 1, zoom = 1) => { const a = clamp(t - before, 0, Math.max(0, this.t - len * rate)), b = a + len * rate; if (kind !== "gone" && filmed.length > 20 && s.filter((q) => q[0] >= a && q[0] <= b && q[ON]).length < len * rate * 4) return; cuts.push({ kind, prio, from: a, to: b, at: t, len, rate, zoom }); };
    add("wide", 2, from[0][0], 0, 5); for (const [k, prio, before, len, rate, zoom] of [["farm", 9, 1.4, 6.5, 0.7, 0.8], ["power", 6, 1, 4.5, 0.8, 0.8], ["bolt", 4, 0.7, 4]]) { const e = this.e.find((x) => x.kind === k && x.on !== false); if (e) { const n = cuts.length; add(k, prio, e.t, before, len, rate, zoom); if (k !== "bolt" && cuts.length > n) cuts[n].spot = e; } }
    const near = pick(from, (q) => -q[GAP]), fast = pick(from, (q) => q[V]), air = s.find((q) => q[AIR]); if (near[GAP] < 330) add("close", 8, near[0], 3, 5.5); if (fast[V] > 25) add("speed", 3, fast[0], 2, 4.5); if (air) add("gone", 10, air[0], 1, 6.2);
    const best = []; for (const c of cuts.sort((a, b) => b.prio - a.prio)) if (best.length < 5 && !best.some((b) => c.from < b.to && c.to > b.from)) best.push(c); best.sort((a, b) => a.from - b.from);
    const kmh = Math.round(fast[V] * 3.6), n = p.viewers >= 1000 ? (p.viewers / 1000).toFixed(1) + " million" : Math.max(1, p.viewers) + " thousand", LINES = serious ? {
      wide: (m) => [`Our crew first sees the tornado at ${m} metres. It is fully on the ground.`, `This is the first contact, ${m} metres out, with the funnel in full view.`], bolt: () => ["Lightning strikes ahead of the storm, one more danger for everyone still on the road.", "The storm around it is just as dangerous. Lightning hits the open fields."],
      power: () => ["The flash you see is a power line coming down. Homes across the county are dark.", "Here the tornado takes out the power lines beside the road."], farm: () => ["The tornado hits a farm directly. The buildings are gone in seconds. The family had left in time.", "This farm took a direct hit. Nobody was inside."],
      close: (m) => [`At its closest, our crew is ${m} metres from the edge, with debris all around the truck.`, `${m} metres. The wind here is strong enough to lift a car.`], speed: () => [`The crew moves at ${kmh} kilometres an hour to stay ahead of the storm.`, `At ${kmh} kilometres an hour, they look for a safe way past.`], gone: () => ["Then the wind takes the truck. The driver survived, thanks to the armour.", "This is the moment the truck leaves the ground. The driver was found alive."],
    } : {
      wide: (m) => filmed.length > 20 ? [`This is our driver's first look at it, from ${m} metres. Still sensible.`, `First contact, ${m} metres out. Note the calm driving. It does not last.`] : ["Our driver forgot to press record, so this comes from the camera of a passing cow."],
      bolt: () => ["Then the sky takes a photo of its own.", "Lightning, right on cue. We did not pay extra for that."], power: () => ["There go the lights. If you are watching this on a toaster, thank you.", "The power lines leave the network. So do some of our viewers."],
      farm: () => ["Here the barn leaves home. The family was safe in town, at a barn dance.", "That is a barn. That was a barn. And that is weather. Nobody was home."], close: (m) => [`${m} metres. From there you can read its name tag.`, `Our driver is now ${m} metres away. Our lawyer is much further.`],
      speed: () => [`${kmh} kilometres an hour. The coffee is on the ceiling.`, `Here they do ${kmh}. The speed limit was also blown away.`], gone: () => ["And here the truck stops being a truck, and becomes a plane.", "Our driver has now left the road. Also the ground."],
    }, TAG = { wide: (m) => `First sight, ${m} m`, bolt: () => "Lightning strike", power: () => "County without power", farm: () => "Barn, departing", close: (m) => `Closest: ${m} m`, speed: () => `${kmh} km/h`, gone: () => "Truck, airborne" };
    for (const c of best) { const m = c.kind === "close" ? Math.max(5, Math.round(near[GAP] / 5) * 5) : g(c.at); c.say = any(LINES[c.kind](m)); c.tag = TAG[c.kind](m); }
    // A piece to camera wants a truck that hardly moves, and a storm that is near but still whole.
    const spot = (k) => pick(land, (q) => -Math.abs(q[GAP] - 260) / 90 - q[V] / 14 - Math.abs(q[0] / this.t - k) * 2.5 + q[POWER] * 4)[0];
    const hi = { still: true, from: spot(0.3), len: 5, say: any(serious ? [[`Good evening. I'm ${REPORTER}, on the prairie, where a tornado touched down a short time ago.`], [`Good evening. A second and larger tornado is on the ground behind me. I'm ${REPORTER}.`], [`I'm ${REPORTER}. Behind me is the largest tornado this county has seen in years. It is a mile wide.`]][p.round] : [[`Good evening. I'm ${REPORTER}, and that is a tornado. My contract says this is fine.`, `${REPORTER} for Storm Desk, from the exact spot where the map says: do not stand here.`], [`${REPORTER} again. It is wider than yesterday, and so is our insurance form.`, `Good evening from the wet side of the lens. I'm ${REPORTER}, and I can hear a train that is not a train.`], [`I'm ${REPORTER}. This one is a mile wide, so I will simply point in every direction.`, `${REPORTER}, Storm Desk. They told everyone to leave. They told me to stand a bit more to the left.`]][p.round]) };
    const bye = { still: true, end: true, from: spot(0.75), len: 5, say: any(serious ? (p.thrown ? ["The driver is safe tonight. The truck did not make it. If you hear a warning, take shelter at once."] : [`${n} people watched these pictures live. If you hear a warning, take shelter at once. ${REPORTER}, Storm Desk.`, `The storm has now passed, and nobody was hurt. For ${n} viewers tonight, this is ${REPORTER}, Storm Desk.`]) : p.thrown ? ["The driver walked away. The truck, as you can see, did not. Back to the studio.", "Our driver is fine and wants a taller truck. Back to the studio, if it is still there."] : p.near < 130 ? [`${n} viewers saw that, and one of them was my mother. ${REPORTER}, Storm Desk.`, `${n} viewers, one truck, no plan. I'm ${REPORTER}. Good night, and close your windows.`] : [`${n} viewers watched. The tornado asked us to come closer next time. ${REPORTER}, Storm Desk.`, `That was the storm, for ${n} viewers. It has now left without paying. ${REPORTER}, Storm Desk.`]) };
    return [hi, ...best, bye];
  }
}

/** The reporter, from Blender: a body in a raincoat, and a head that nods while it talks and looks round at the storm. */
export class Reporter {
  constructor(scene, geo) { const m = solid({ cloth: true }); this.g = new THREE.Group(); this.head = new THREE.Mesh(geo.face, m); this.head.position.y = 1.535; this.g.add(new THREE.Mesh(geo.reporter, m), this.head); this.g.traverse((o) => { o.frustumCulled = false; }); this.g.visible = false; this.g.rotation.order = "YXZ"; scene.add(this.g); this.t = 0; }
  /** In front of the camera, off to the left, with the back to the storm. */
  stand(cam, tall) { const e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l, d = tall ? 3.1 : 2.5, s = tall ? 0.5 : 0.85, c = cam.position, x = c.x + fx * d + fz * s, z = c.z + fz * d - fx * s; this.g.position.set(x, height(x, z), z); this.turn = Math.atan2(c.x - x, c.z - z) + 0.12; this.t = 0; this.g.visible = true; }
  update(dt, talking) { if (!this.g.visible) return; const t = (this.t += dt), k = (this.k = damp(this.k ?? 0, talking ? 1 : 0.15, 8, dt)), look = clamp(Math.min(t - 1.5, 2.9 - t) * 4, 0, 1); this.g.rotation.set(-0.035 + Math.sin(t * 1.7) * 0.012, this.turn + Math.sin(t * 0.9) * 0.05, Math.sin(t * 2.3) * 0.014); this.head.rotation.set((Math.sin(t * 7.3) * 0.045 + Math.sin(t * 4.1) * 0.04) * k, Math.sin(t * 1.3) * 0.08 + look * 0.75, Math.sin(t * 2.9) * 0.035 * k); }
}
