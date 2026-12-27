// Storm Chaser: the states of a season (three chases, each followed by the desk), the cameras, the filming and the
// danger. The assistant, when there is one, is the producer: it gets the footage, writes the headline and names the next
// shots. Its answer opens the game again, which shows the best shot once more from the numbers that came along.
import * as THREE from "three";
import { clamp, damp, lerp, rng, smooth } from "./util.js";
import { height, seed as SEED, CELL } from "./land.js";
import { Air, STORMS, U, makeNoise, setStorm } from "./air.js";
import { Ground } from "./ground.js";
import { unpack } from "./models.js";
import { Scenery } from "./scenery.js";
import { Truck, lerpAngle } from "./truck.js";
import { Tornado } from "./storm.js";
import { Bolt, Particles, Post, Streaks } from "./post.js";
import { Film, REPORTER, Reporter } from "./film.js";
import { Radar } from "./radar.js";
import { Sound } from "./audio.js";
import { FIRST, SHOTS, spoken, gotOf, headline, line, nameOf, open, pack, wishes } from "./desk.js";
import { CSS, HTML } from "./ui.js";

let root, box, host = {}, save, sound; const $ = (id) => root.getElementById(id), params = new URLSearchParams(location.search), phone = () => matchMedia("(pointer: coarse)").matches;
const LEVELS = [
  { name: "Low", cap: 1, msaa: 0, sky: 170, tor: 190, steps: 20, blades: 6500, patch: 46, reach: 520, rain: 0.35 },
  { name: "Medium", cap: 1.35, msaa: 2, sky: 230, tor: 250, steps: 26, blades: 13000, patch: 58, reach: 760, rain: 0.65 },
  { name: "High", cap: 1.75, msaa: 4, sky: 340, tor: 360, steps: 34, blades: 30000, patch: 78, reach: 1100, rain: 1 },
];
const LONG = 95, KEY = "storm-chaser", mem = {}, fresh = () => ({ best: 0, sound: true, quality: -1, runs: 0, tone: 0 });
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") ?? mem.s; } catch { return mem.s; } }, keep = () => { mem.s = save; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} host.save?.(save); };
function load() { const s = host.saved ?? read(); save = fresh(); if (s && typeof s === "object") { save.best = clamp(Math.round(+s.best) || 0, 0, 999999); save.sound = s.sound !== false; save.tone = s.tone === 1 ? 1 : 0; save.quality = [0, 1, 2].includes(s.quality) ? s.quality : -1; save.runs = clamp(Math.round(+s.runs) || 0, 0, 9999); } }
const V = new THREE.Vector3(), W = new THREE.Vector3(), AT = new THREE.Vector3(), w = { x: 0, z: 0 }, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const thousands = (n) => (n >= 1000 ? (n / 1000).toFixed(n < 10000 ? 2 : 1) : String(Math.round(n))), word = (n) => (n >= 1000 ? "million viewers" : "thousand viewers"), views = (n) => thousands(n) + " " + word(n), clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

class Game {
  constructor() {
    const r = this.r = new THREE.WebGLRenderer({ canvas: $("view"), antialias: false, powerPreference: "high-performance", stencil: false }); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    this.auto = save.quality < 0; this.level = params.has("q") ? clamp(+params.get("q") || 0, 0, 2) : this.auto ? (phone() ? 1 : 2) : save.quality; if (params.has("q")) this.auto = false; this.scale = 1; this.fps = [];
    makeNoise(); const geo = unpack(); this.scene = new THREE.Scene(); this.scene.environmentIntensity = 2.1; this.cam = new THREE.PerspectiveCamera(58, 1, 0.15, 9000);
    this.air = new Air(r, this.scene); this.ground = new Ground(this.scene); this.world = new Scenery(this.scene, geo); this.truck = new Truck(this.scene, geo); this.anchor = new Reporter(this.scene, geo); this.post = new Post(r); this.sun = new THREE.DirectionalLight("#fff", 1.6); this.scene.add(this.sun);
    this.dust = new Particles(this.scene, 320, false); this.sparks = new Particles(this.scene, 160, true); this.rain = new Streaks(this.scene, 2600, 0.012, "#cfdadf", [46, 30, 46]); this.chaff = new Streaks(this.scene, 700, 0.03, "#6a5030", [60, 26, 60]); this.bolt = new Bolt(this.scene); this.radar = new Radar($("radar"));
    this.keys = {}; this.stick = { on: false, x: 0 }; this.time = 0; this.camS = { shake: 0, yaw: Math.PI / 2, film: 0, fov: 58 }; this.fx = { tape: 0, hurt: 0, water: 0, fade: 0 }; this.rand = Math.random; this.pop_ = 0;
    this.sizer = new ResizeObserver(() => this.resize()); this.ground.plant(LEVELS[this.level].blades, LEVELS[this.level].patch); this.resize(); this.sizer.observe(box); this.bind();
    const back = host.chat?.reply ? open(host.chat.reply.keep) : null; if (back) this.answered(back, host.chat.reply.answer); else this.menu();
  }
  resize() { const q = LEVELS[this.level], cw = Math.max(16, box.clientWidth), ch = Math.max(16, box.clientHeight), d = Math.min(devicePixelRatio || 1, q.cap) * this.scale * (params.has("s") ? +params.get("s") : 1), W2 = Math.max(16, Math.round(cw * d)), H2 = Math.max(16, Math.round(ch * d)); this.r.setPixelRatio(1); this.r.setSize(W2, H2, false); this.H = H2; this.cam.aspect = cw / ch; this.post.resize(W2, H2, q); this.air.resize(W2, H2, q); }
  setLevel(i) { this.level = i; this.scale = 1; this.ground.plant(LEVELS[i].blades, LEVELS[i].patch); this.world.key = ""; this.resize(); }
  state_(s) { if (s !== "news" && s !== "tv") { this.anchor.g.visible = false; sound.quiet(); } this.state = s; box.dataset.state = s; }

  // ---- the season ----
  land(seed) { this.seed = seed; const r = rng(seed + 17); SEED.x = Math.floor(r() * 9000); SEED.z = Math.floor(r() * 9000); U.uSeed.value[0] = SEED.x; U.uSeed.value[1] = SEED.z; }
  storm(k) { this.kind = setStorm(k); this.sun.color.copy(U.uGapCol.value); this.sun.position.copy(U.uGap.value).setY(0.42); this.post.u.uExpo.value = this.kind.expo; this.air.bake(this.scene); this.world.reset(); this.dust.clear(); this.sparks.clear(); U.uPop.value.w = 0; this.nextBolt = 4; }
  menu() { this.season = null; this.land(4211); const k = 1; this.kindAt = k; this.tor = new Tornado(STORMS[k], 330, -330, 1.1, 5, 95); this.storm(k); this.truck.place(0, 2, Math.PI / 2, 0); this.state_("menu"); this.ui(); this.snap = true; }
  begin() { const seed = params.has("seed") ? +params.get("seed") : Math.floor(Math.random() * 1000000); this.season = { seed, round: 0, total: 0, mask: 0, ...FIRST }; this.chase(); }
  chase() {
    const s = this.season; sound.start(); if (phone()) host.setFull?.(true); this.land((s.seed + s.round * 7919) % 1000000); const k = s.round, R = rng(s.seed + k);
    // It comes from the side the bright sky is on or off, and crosses the road ahead of the truck.
    const side = R() < 0.5 ? -1 : 1, x = 520 + R() * 130, z = side * (260 + R() * 80 + STORMS[k].R); this.kindAt = k; this.tor = new Tornado(STORMS[k], x, z, side > 0 ? 2.25 : 0.9, s.seed + k, LONG + 2); this.storm(k); this.truck.place(0, 2, Math.PI / 2, 16);
    this.c = { t: LONG, viewers: 0, steady: 1, held: 0, near: 9999, got: new Set(), run: {}, dare: false, since: 0, shot: null, top: -1, radio: 0, said: {}, thrown: false, clip: 0, lastFarm: 99 }; this.film = false; this.movie = new Film(); this.toss = null; this.fx.water = 0; this.snap = true; this.camS.film = 0; this.state_("chase"); $("pops").replaceChildren(); this.wants(); this.say("start"); this.hint(save.runs < 2 && k === 0 ? 0 : -1); if (k > 0) sound.play("siren");
  }
  hint(n) { this.hinting = n; const e = $("hint"); e.hidden = n < 0; if (n < 0) return; e.replaceChildren(); const t = [["Drag left and right to steer. The truck drives itself.", "Steer with the arrows or A and D. The truck drives itself."], ["Hold Film when you see the tornado. Closer is worth more.", "Hold Space to film the tornado. Closer is worth more."]][n]; e.textContent = t[phone() ? 0 : 1]; this.hintT = 6; }
  /** The chase is over: by the clock, or because the truck went with the wind. */
  cut() {
    const c = this.c, s = this.season; this.movie.close(this.world); sound.play("cut"); if (c.thrown) c.viewers *= 0.5; c.viewers = Math.round(c.viewers); s.total += c.viewers; let m = 0; SHOTS.forEach((x, i) => { if (c.got.has(x.id)) m |= 1 << i; }); s.mask |= m; if (!c.shot) c.shot = this.still();
    this.pack = { seed: s.seed, round: s.round, total: s.total, mask: m, shot: c.shot, near: c.near > 9000 ? 9999 : Math.round(c.near), dare: s.dare, viewers: c.viewers, thrown: c.thrown }; this.last = s.round === 2;
    $("c-head").textContent = c.thrown ? "Truck lost. Footage saved." : c.viewers < 200 ? "That's a wrap. Barely." : ["First storm in the can", "Second storm in the can", "The big one, in the can"][s.round];
    const row = (a, b) => { const d = document.createElement("div"), t = document.createElement("dt"), v = document.createElement("dd"); t.textContent = a; v.textContent = b; d.append(t, v); return d; }; $("c-rows").replaceChildren(row(word(c.viewers) + (c.thrown ? ", halved" : ""), thousands(c.viewers)), row("closest shot", c.near > 9000 ? "none" : Math.round(c.near) + " m"), row("season so far", thousands(s.total) + (s.total >= 1000 ? " M" : " k")));
    const got = [...c.got].map(nameOf); $("c-got").textContent = got.length ? "On tape: " + got.join(", ") + "." : "No special shots on tape this time."; this.replay(this.pack, STORMS[s.round]); this.state_("cut"); this.seen(false); this.fx.tape = 1; $("c-got").hidden = false;
  }
  still() { return { x: this.truck.x, z: this.truck.z, yaw: this.truck.yaw, tx: this.tor.x, tz: this.tor.z, t: this.tor.t, age: this.c?.lastFarm < 25 ? this.c.lastFarm : -1 }; }
  /** Puts a shot back in front of the camera: the land, the storm, the truck and, if one was hit, the farm in the air. */
  replay(p, kind) {
    const k = p.round, q = p.shot; this.land((p.seed + k * 7919) % 1000000); this.kindAt = k; this.tor = new Tornado(kind, q.tx, q.tz, 1, p.seed + k, LONG + 2); this.tor.t = Math.min(q.t, LONG - 14); this.tor.update(0, false); const full = kind.R * (0.8 + 0.32 * smooth(0, 58, q.t)); this.tor.r = this.tor.full = full; this.tor.update(0, false); this.storm(k); this.truck.place(q.x, q.z, q.yaw, 0); this.toss = null; this.world.reset(); this.age = q.age; this.snap = true; this.camS.film = 1; this.showT = 0;
    if (q.age >= 0) { this.world.update(this.cam.position, this.tor, 0, 700); for (const [id] of this.world.hits) this.world.struck(id, Math.max(2, q.age)); this.world.events.length = 0; }
  }
  /** The report was watched, or not yet: which button comes first. */
  seen(v) { $("roll").textContent = v ? "Watch again" : "Watch the report"; $("roll").className = v ? "alt" : "go"; $("send").className = v ? "go" : "alt"; $("roll").parentNode.classList.toggle("back", v); }
  /** The news: the film of this chase, cut into a report. */
  roll() { sound.play("news"); this.from = this.state; this.replay(this.pack, STORMS[this.pack.round]); this.show = this.movie.report(this.pack, Math.random, save.tone); this.state_("tv"); this.cutTo(0); }
  cutTo(i) {
    const c = this.show[i]; if (!c) return this.aired(); this.shot = Object.assign(c, { i, t: 0, bolt: 0 }); this.movie.seek(this.world, c.from); this.dust.clear(); this.sparks.clear(); this.anchor.g.visible = false; this.stood = false; this.camS.shake = 0; this.snap = true; this.camS.film = 1; this.showT = 0; this.fx.tape = 0.45; this.toss = null; this.nextBolt = 99;
    const s = $("tv-strap"); s.firstChild.textContent = c.still ? REPORTER : "On film"; s.lastChild.textContent = c.still ? "Live from the storm" : c.tag; for (const e of [s, $("tv-say")]) { e.style.animation = "none"; void e.offsetWidth; e.style.animation = ""; } $("tv-say").textContent = c.say; sound.speak(c.say); this.air_(0);
  }
  /** A frame of the report: the film's own numbers, played again. */
  air_(dt) {
    const c = this.shot, m = this.movie, T = this.truck, go = dt * (c.rate ?? 1); c.t += dt; const at = c.still ? c.from : Math.min(m.t, c.from + c.t * c.rate), f = m.put(T, this.tor, at, c.still ? Math.min(m.t, c.from + c.t) : at); this.tor.update(dt, false);
    if (c.still) { T.v = T.f = 0; this.park(c.end); } else if (f) this.toss = { ...f, t: (this.toss?.t ?? 0) + go }; else T.show(go, 0);
    if (!c.still) for (const e of m.e) if (e.t > at - go && e.t <= at) { if (e.kind === "bolt") this.strike(e.x, e.z); else if (e.kind === "hit") { sound.play("hit"); this.camS.shake = 0.5; } }
    this.showT += dt; if (c.t > c.len && ((sound.talk ?? 0) <= 0 || c.t > c.len + 9)) this.cutTo(c.i + 1);
  }
  /** Where the truck stands behind the reporter: on its wheels, or as the storm left it. */
  park(end) { const T = this.truck; if (end && this.pack.thrown) { T.toss(T.x, height(T.x, T.z) + 1.82, T.z, 0.06, T.yaw + 0.5, 2.95); T.y = height(T.x, T.z); } else T.show(0.016, 0); }
  aired() { this.show = null; this.toss = null; sound.quiet(); if (this.from === "cut" && !(host.chat?.on && host.chat.ask)) return this.answered(this.pack, null); this.replay(this.pack, STORMS[this.pack.round]); this.stood = false; this.anchor.g.visible = false; this.state_(this.from); if (this.from === "cut") this.seen(true); }
  /** The footage goes to the desk: to the assistant where there is one, else the game's own producer answers. */
  send() {
    sound.play("tap"); if (!host.chat?.on || !host.chat.ask) return this.answered(this.pack, null); const p = this.pack, got = gotOf(p.mask).map(nameOf), v = { chase: p.round + 1, storm: STORMS[p.round].size, got, near: p.near > 9000 ? "nowhere near" : p.near, viewers: p.viewers, truck: p.thrown ? "thrown by the tornado" : "still in one piece" };
    const ok = this.last ? host.chat.ask("final", { ...v, total: p.total, best: got.length ? got : ["Whole funnel"] }, pack(p)) : host.chat.ask("clip", { ...v, dare: p.dare, shots: SHOTS.map((s) => s.name), next: STORMS[p.round + 1].size }, pack(p)); if (ok === false) return this.answered(p, null);
    this.state_("wait"); this.waitT = 0; $("again").hidden = $("skip").hidden = true;
  }
  /** The producer's answer, or none: the shot goes on air under its headline, and the next chase is set. */
  answered(p, answer) {
    this.pack = p; this.last = p.round === 2; const r = rng(p.seed + p.round * 31 + 5), got = gotOf(p.mask), next = wishes(answer, p.round, r); this.season = { seed: p.seed, round: p.round, total: p.total, mask: p.mask, ...next }; if (this.state !== "cut" && this.state !== "wait") this.replay(p, STORMS[p.round]);
    const [said, live] = spoken(answer?.say); $("n-head").textContent = said || headline({ ...p, got, last: this.last }, r); const n = $("n-next"), a = document.createElement("b"), b = document.createElement("span");
    if (this.last) { const top = p.total > save.best; if (top) save.best = p.total; save.runs++; keep(); host.best?.(p.total); a.textContent = `Season total: ${views(p.total)}`; b.textContent = top ? "Your best season yet." : `Your best season: ${views(save.best)}.`; }
    else { a.textContent = `The producer wants: ${next.want.map(nameOf).join(" and ")}, twice the viewers.`; b.textContent = `And dares you to film from ${next.dare} m. Next up: ${STORMS[p.round + 1].size}.`; }
    $("n-say").hidden = !live; $("n-say").textContent = live ? `${REPORTER}: \u201c${live}\u201d` : ""; $("n-roll").hidden = !this.movie?.broke; if (live) sound.speak(live); this.stood = false; this.anchor.g.visible = false; n.replaceChildren(a, b); $("next").textContent = this.last ? "New season" : p.round === 0 ? "Chase number two" : "Chase the big one"; this.state_("news"); this.fx.tape = 0.8; sound.play("news");
  }
  next() { sound.start(); sound.play("tap"); if (this.last) return this.begin(); this.season.round++; this.chase(); }
  pause(auto) { if (this.state !== "chase") return; this.state_("pause"); this.film = false; this.keys = {}; this.stick.on = false; $("stick").hidden = true; this.tBrake = false; if (!auto) sound.play("tap"); }
  resume() { if (this.state === "pause") { this.state_("chase"); sound.wake(); this.skip = true; } }

  // ---- a frame ----
  frame(now) { if (this.gone) return; requestAnimationFrame((t) => this.frame(t)); if (this.manual || document.hidden) return; const raw = this.lastT ? (now - this.lastT) / 1000 : 0.016; this.lastT = now; if (this.fps30 && !this.odd) { this.odd = true; this.owed = raw; return; } const all = raw + (this.fps30 ? this.owed ?? 0 : 0); this.odd = false; this.adapt(all); this.tick(this.skip ? 0.016 : Math.min(all, 0.05)); this.skip = false; this.draw(); }
  adapt(raw) {
    if (params.has("fps")) { const m = (this.mt ??= { n: 0, t: 0 }); m.n++; m.t += raw; if (m.t > 1) { $("fps").hidden = false; $("fps").textContent = `${Math.round(m.n / m.t)} fps, ${LEVELS[this.level].name} ${Math.round(this.scale * 100)}%`; this.mt = null; } }
    if (!this.auto || raw > 0.4 || this.state === "pause") return; this.fps.push(raw); if (this.fps.length < 80) return; const ms = this.fps.sort((a, b) => a - b)[48] * 1000; this.fps.length = 0; if (this.fps30) return;
    if (ms > 21) { if (this.scale > 0.8) { this.scale -= 0.15; this.resize(); } else if (this.level > 0) this.setLevel(this.level - 1); else if (this.scale > 0.56) { this.scale -= 0.15; this.resize(); } else this.fps30 = ms > 24; }
  }
  tick(dt) {
    if (this.state === "pause") return; const T = this.truck, tor = this.tor, live = this.state === "chase"; this.time += dt; U.uTime.value += dt; const inp = this.input();
    sound.talk = Math.max(0, (sound.talk ?? 0) - dt); if (live) this.play(dt, inp); else if (this.state === "tv") this.air_(dt); else { tor.update(dt, false); if (this.state === "menu") { T.f = 0; T.show(dt, 0); } else { if (this.state === "news") this.park(true); else T.show(dt, 1); this.showT += dt; } if (this.state === "wait") { this.waitT += dt; if (this.waitT > 15) $("again").hidden = $("skip").hidden = false; } }
    for (const e of this.world.events.splice(0)) this.event(e); this.weather(dt); this.view(dt); const c = this.cam.position; this.world.update(c, tor, this.state === "tv" && !this.shot.still ? dt * this.shot.rate : dt, LEVELS[this.level].reach);
    const g = Math.max(4, tor.gap(c.x, c.z)), near = clamp(1.15 - Math.pow(g / 900, 0.45), 0, 1) * tor.power, dx = tor.x - c.x, dz = tor.z - c.z, d = Math.hypot(dx, dz) || 1; V.set(1, 0, 0).applyQuaternion(this.cam.quaternion); sound.update({ near, side: (dx * V.x + dz * V.z) / d, wind: this.wind ?? 0, speed: (live || this.state === "tv") && !this.toss ? T.v : 0, rough: T.jolt ?? 0, gas: inp.gas, wet: U.uWet.value, vol: live ? 1 : this.state === "tv" ? (sound.talk > 0 ? 0.3 : 0.7) : 0.45 });
  }
  input() { const k = this.keys; let x = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0); if (this.stick.on) x = this.stick.x; const b = k.ArrowDown || k.KeyS || this.tBrake ? 1 : 0; if (!b) this.backing = false; else if (!this.wasB) this.backing = Math.abs(this.truck.f ?? 0) < 1; this.wasB = b; const hold = b && !this.backing && (this.truck.f ?? 0) <= 0.4; if (hold) { this.truck.vx *= 0.8; this.truck.vz *= 0.8; } this.film = this.state === "chase" && !this.toss && Boolean(k.Space || this.tFilm || this.botFilm); return this.bot ? this.bot() : { x, gas: b ? 0 : 1, brake: b && !hold ? 1 : 0 }; }

  play(dt, inp) {
    const c = this.c, T = this.truck, tor = this.tor, s = this.season; tor.update(dt, true); c.t -= dt; c.lastFarm += dt; this.movie.take(dt, T, tor, this.film, this.toss?.spin); if (this.toss) return this.fly(dt); T.update(dt, inp, tor, this.world); const g = tor.gap(T.x, T.z);
    if (T.crash > 3) { this.camS.shake = Math.min(1.4, T.crash * 0.09); sound.play("hit"); this.hurt(T.crash * 1.1); c.steady = 1; }
    // Things in the air hit the truck, the more the nearer it is.
    if (g < 95 && tor.power > 0.5) { this.debris = (this.debris ?? 1) - dt * (1 - g / 110) * 1.25; if (this.debris < 0) { this.debris = 0.5 + Math.random() * 1.4; const h = 4 + Math.random() * 7 + this.kindAt * 1.5; this.hurt(h); this.camS.shake = Math.max(this.camS.shake, 0.4 + h * 0.05); sound.play(Math.random() < 0.3 ? "glass" : "hit"); this.movie.mark("hit", T.x, T.z); if (Math.random() < 0.4) this.say("hit"); for (let i = 0; i < 9; i++) this.sparks.add(T.x + (Math.random() - 0.5) * 2, T.y + 1.3, T.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 9, Math.random() * 6, (Math.random() - 0.5) * 9, 0.09, 0.5, [2.4, 1.3, 0.4], 1, { fall: 9 }); } }
    if ((g < 3 + tor.r * -0.12 && tor.power > 0.55) || T.armour <= 0) return this.lift();
    // Filming: viewers for every second, more the closer, and more the longer it runs without a break.
    const d = Math.hypot(tor.x - T.x, tor.z - T.z), on = this.film && tor.power > 0.12; if (on && !this.rolling) { sound.play("rec"); if (this.hinting === 1) this.hint(-1); } if (!on && this.rolling) { sound.play("cut"); c.steady = 1; } this.rolling = on;
    if (on) {
      c.held += dt; c.since = 0; c.clip += dt; c.steady = clamp(c.steady + dt * (T.jolt > 0.75 ? -0.10 : 0.22), 1, 3); const rate = 8.5 * Math.pow(clamp(360 / Math.max(g, 14), 0.4, 11), 0.86) * c.steady * [1, 1.25, 1.6][s.round] * (g > 1100 ? 0.3 : 1) * tor.power; c.viewers += rate * dt; c.near = Math.max(0, Math.min(c.near, g)); const seen = smooth(20 + tor.r * 0.5, 90 + tor.r * 1.1, g), best = rate * seen * (c.lastFarm < 9 ? 2.4 : 1); if (seen > 0.1 && best > c.top * 1.06) { c.top = best; c.shot = this.still(); }
      const run = (id, ok, n) => { c.run[id] = ok ? (c.run[id] ?? 0) + dt : Math.max(0, (c.run[id] ?? 0) - dt * 0.5); if (c.run[id] >= n) this.got(id); }; run("wide", g > 400 && g < 1000, 4); run("close", g < 130, 2); run("speed", T.v * 3.6 >= 90, 3); const ahead = Math.abs(Math.atan2(Math.sin(Math.atan2(T.x - tor.x, T.z - tor.z) - tor.head), Math.cos(Math.atan2(T.x - tor.x, T.z - tor.z) - tor.head))); run("path", ahead < 0.55 && g < 350, 3);
      if (g <= s.dare && !c.dare) { c.dareT = (c.dareT ?? 0) + dt; if (c.dareT > 1) { c.dare = true; const n = Math.round(150 + (400 - s.dare) * 1.1); c.viewers += n; this.pop("Dare met", `+${n}k`); sound.play("shot"); this.say("dare"); } }
    } else c.since += dt;
    if (this.hinting >= 0) { this.hintT -= dt; if (this.hintT < 0) this.hint(this.hinting === 0 ? 1 : -1); }
    c.radio -= dt; if (c.radio < -5) { if (c.t < 30 && !c.said.late) { c.said.late = 1; this.say("late"); } else if (g < 90) this.say("close"); else if (c.since > 13) this.say("quiet"); else if (g > 750) this.say("far"); else if (on && c.clip > 5) { c.clip = 0; this.say("film"); } }
    if (c.t <= 0) this.cut();
  }
  hurt(n) { this.truck.armour = Math.max(0, this.truck.armour - n); this.fx.hurt = Math.min(1, this.fx.hurt + 0.25 + n * 0.03); }
  got(id) { const c = this.c; if (c.got.has(id)) return; c.got.add(id); const x2 = this.season.want.includes(id), n = x2 ? 300 : 150; c.viewers += n; this.pop(nameOf(id), `+${n}k`); sound.play("shot"); this.wants(); }
  pop(a, b) { const p = document.createElement("p"), s = document.createElement("span"); s.textContent = " " + b; p.append(a, s); $("pops").append(p); setTimeout(() => p.remove(), 2000); while ($("pops").childElementCount > 3) $("pops").firstChild.remove(); }
  say(kind) { const c = this.c; if (!c) return; c.radio = kind === "start" ? 1 : 2.5; const e = $("radio"); e.textContent = line(kind); e.classList.add("on"); clearTimeout(this.sayT); this.sayT = setTimeout(() => e.classList.remove("on"), 3400); sound.play("radio"); }
  event(e) {
    const T = this.truck, live = this.state === "chase", d = Math.hypot(e.x - T.x, e.z - T.z); if (live) this.movie.mark(this.film ? e.kind : "", e.x, e.z);
    if (e.kind === "farm") { if (this.c && live) this.c.lastFarm = 0; if (this.state === "tv") sound.play("farm"); for (let i = 0; i < 26; i++) this.dust.add(e.x + (Math.random() - 0.5) * 40, height(e.x, e.z) + Math.random() * 9, e.z + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 14, 3 + Math.random() * 9, (Math.random() - 0.5) * 14, 6 + Math.random() * 7, 3 + Math.random() * 2, [0.34, 0.28, 0.21], 0.5, { grow: 5, drag: 0.7 }); if (live && d < 900) { sound.play("farm"); if (this.film) this.got("farm"); this.say("farm"); this.camS.shake = Math.max(this.camS.shake, 0.5 * clamp(1 - d / 500, 0, 1)); } }
    else { if (this.state === "tv") sound.play("power"); U.uPop.value.set(e.x, e.y, e.z, 1); this.pop_ = 1; for (let i = 0; i < 28; i++) this.sparks.add(e.x, e.y, e.z, (Math.random() - 0.5) * 22, Math.random() * 14, (Math.random() - 0.5) * 22, 0.35, 0.7 + Math.random() * 0.8, [1.2, 3, 2.7], 1, { fall: 12, drag: 0.6 }); this.sparks.add(e.x, e.y, e.z, 0, 0, 0, 42, 0.5, [0.7, 2.6, 2.2], 0.8); if (live && d < 1000) { sound.play("power"); if (this.film) this.got("power"); if (Math.random() < 0.6) this.say("power"); } }
  }
  strike(x, z) { U.uFlashAt.value.set(x, 480, z); this.bolt.strike(x, height(x, z), z, 470); const c = this.cam.position; if (this.state !== "menu") sound.play("thunder", Math.hypot(x - c.x, z - c.z)); }
  weather(dt) {
    const T = this.truck, tor = this.tor, c = this.cam.position, live = this.state === "chase"; this.nextBolt -= dt; const flash = this.bolt.update(dt, calm); U.uFlash.value = flash * 1.5; this.pop_ = Math.max(0, this.pop_ - dt * 1.7); U.uPop.value.w = this.pop_ * this.pop_ * (calm ? 0.4 : 1) * 5;
    if (this.nextBolt < 0) { this.nextBolt = [7, 6, 4][this.kindAt] * (0.6 + Math.random() * 0.9); const a = Math.atan2(tor.x - c.x, tor.z - c.z) + (Math.random() - 0.5) * 1.5, r = 380 + Math.random() * 1000, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; this.strike(x, z); if (live) this.movie.mark(this.film ? "bolt" : "", x, z); if (live && this.film) { this.got("bolt"); if (Math.random() < 0.4) this.say("bolt"); } }
    this.wind = tor.wind(c.x, c.z, w); V.set(w.x + 5, 0, w.z + 3); U.uWind.value.copy(V); W.copy(c).sub(this.camAt ?? c).divideScalar(Math.max(dt, 0.001)); if (W.length() > 90) W.set(0, 0, 0); (this.camAt ??= new THREE.Vector3()).copy(c); const q = LEVELS[this.level];
    AT.copy(V).multiplyScalar(0.8); AT.y = -11; this.rain.update(dt, AT, W, U.uWet.value * 0.5, q.rain * (0.3 + 0.7 * U.uWet.value)); AT.copy(V); AT.y = 1.5 + Math.sin(this.time) * 2; this.chaff.update(dt, AT, W, clamp((this.wind - 9) / 26, 0, 0.85), q.rain);
    // What the wheels throw up, and the dust the wind takes off the ground.
    if ((live || this.state === "tv") && !this.toss && T.v > 5) { this.trail = (this.trail ?? 0) + dt * T.v * (T.on === "road" ? 1.0 * U.uWet.value : 1.5); while (this.trail > 1) { this.trail -= 1; const s = Math.sin(T.yaw), k = Math.cos(T.yaw), e = Math.random() < 0.5 ? 0.88 : -0.88, wet = T.on === "road"; this.dust.add(T.x - s * 2 + k * e, T.y + 0.3, T.z - k * 2 - s * e, T.vx * 0.35 + (Math.random() - 0.5) * 2, 1 + Math.random() * 1.6, T.vz * 0.35 + (Math.random() - 0.5) * 2, wet ? 0.7 : 0.9, wet ? 0.7 : 1.7, wet ? [0.55, 0.58, 0.6] : [0.42, 0.33, 0.24], wet ? 0.13 : 0.34, { grow: wet ? 2 : 2.8, drag: 1.1, wind: 0.35, fall: wet ? 1.5 : 0 }); } }
    this.dust.update(dt, this.H * 1.05, V.x, V.z); this.sparks.update(dt, this.H * 1.05); const F = this.fx; F.tape = damp(F.tape, this.toss ? clamp((this.toss.t - 3.4) * 0.5, 0, 0.9) : 0, 5, dt); F.hurt = damp(F.hurt, live && T.armour < 30 && !this.toss ? 0.3 : 0, 2.5, dt); F.water = damp(F.water, clamp(U.uWet.value * 0.5 * (live ? 1 : 0.35), 0, 0.5), 0.4, dt); const u = this.post.u; u.uTape.value = calm ? F.tape * 0.3 : F.tape; u.uHurt.value = F.hurt; u.uWater.value = F.water;
  }
  /** The wind takes the truck. The camera goes along, and half the footage is lost with it. */
  lift() { const T = this.truck, tor = this.tor; this.c.thrown = true; this.film = this.rolling = false; const dx = T.x - tor.x, dz = T.z - tor.z; this.toss = { t: 0, a: Math.atan2(dz, dx), r: Math.max(6, Math.hypot(dx, dz)), y: T.y, spin: [0, T.yaw, 0], rate: [1.1 + Math.random(), 1.6, 1.4 + Math.random()] }; this.camS.shake = 1.2; sound.play("hit"); this.say("gone"); this.hint(-1); }
  fly(dt) { const f = this.toss, tor = this.tor; f.t += dt; const k = smooth(0, 1.4, f.t); f.a -= dt * (0.5 + 1.1 * k) * (60 / (tor.r + 34)); f.r = damp(f.r, tor.r * 1.05 + 9, 1.1, dt); f.y += dt * (3 + 20 * k); f.spin = f.spin.map((v, i) => v + f.rate[i] * k * dt); this.truck.toss(tor.x + Math.cos(f.a) * f.r, f.y, tor.z + Math.sin(f.a) * f.r, ...f.spin); this.truck.y = f.y; this.camS.shake = Math.max(this.camS.shake, 0.35); if (f.t > 5.6) { this.toss = null; this.cut(); } }

  // ---- cameras ----
  view(dt) {
    const T = this.truck, tor = this.tor, S = this.camS, cam = this.cam, tall = cam.aspect < 0.85, dx = tor.x - T.x, dz = tor.z - T.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; let fov;
    if (this.state === "menu") { const a = 0.5 + Math.sin(this.time * 0.07) * 0.22; const e = tall ? 9.5 : 7.4; V.set(T.x - ux * e + uz * 2.6 * Math.cos(a), T.y + 1.25 + Math.sin(this.time * 0.11) * 0.25, T.z - uz * e - ux * 2.6 * Math.cos(a)); AT.set(T.x + ux * 60 + uz * (tall ? 2 : -9), T.y + (tall ? 13 : 12), T.z + uz * 60 - ux * (tall ? 2 : -9)); fov = tall ? 74 : 56; }
    else if (this.toss) { const f = this.toss, far = 8 + smooth(0, 5, f.t) * 5, a = f.a + (far * 0.75) / f.r, r = f.r + far * 0.75; V.set(tor.x + Math.cos(a) * r, f.y + 1.2, tor.z + Math.sin(a) * r); AT.set(T.x, f.y + 0.8, T.z); fov = tall ? 80 : 64; }
    else {
      S.film = damp(S.film, this.state === "chase" ? (this.film ? 1 : 0) : 1, this.film ? 6 : 4.5, dt); S.yaw = lerpAngle(S.yaw, T.yaw, 1 - Math.exp(-(T.v > 1 ? 4.2 : 2) * dt)); if (this.snap) S.yaw = T.yaw; const s = Math.sin(S.yaw), c = Math.cos(S.yaw), back = (tall ? 9.6 : 8.2) + T.v * 0.035, k = smooth(0, 1, S.film);
      // Driving: behind the truck, looking a little towards the storm. Filming: the truck low in the frame, the tornado over it.
      const tv = this.state === "tv" ? this.shot : null, stand = tv?.still || this.state === "news", drift = this.state === "chase" || stand ? 0 : Math.sin(this.showT * 0.16) * 2.2, away = tall ? 11.5 : 10, side = (tall ? 2.3 : 4.1) + drift, turn = clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - T.yaw), Math.cos(Math.atan2(dx, dz) - T.yaw)), -1.1, 1.1) * (tall ? 0.3 : 0.24), h = clamp(d * 0.24, 4, 105) * (tall ? 0.8 : 1);
      V.set(lerp(T.x - s * back, T.x - ux * away + uz * side, k), T.y + lerp(3.1, stand ? 1.75 : 2.5, k), lerp(T.z - c * back, T.z - uz * away - ux * side, k)); const L = Math.min(d, 420), q = L / d; W.set(T.x + Math.sin(S.yaw + turn) * 20, T.y + 2.5, T.z + Math.cos(S.yaw + turn) * 20); AT.set(T.x + dx * q, T.y + h * q, T.z + dz * q); W.sub(V).normalize(); AT.sub(V).normalize(); AT.lerp(W, 1 - k).normalize().multiplyScalar(40).add(V); if (tv) AT.y -= stand ? (tall ? 8 : 9) : tall ? 5 : 2; else if (this.state !== "chase") AT.y -= tall ? 14 : 5; // The panel covers the lower part of a replay.
      // What breaks is shown from close by, with the tornado behind it.
      if (tv?.spot) { const e = tv.spot, far = e.kind === "farm" ? 58 : 40, w = (tv.away ??= Math.atan2(e.z - tor.z, e.x - tor.x) + 0.35), y = height(e.x, e.z); V.set(e.x + Math.cos(w) * far, 0, e.z + Math.sin(w) * far); V.y = Math.max(height(V.x, V.z), y - 3) + 3; AT.set(e.x, y + (tall ? 6 : 7) + this.showT * 0.7, e.z); }
      fov = lerp((tall ? 74 : 60) + T.v * 0.22, (tall ? 66 : 50) - clamp((d - 350) / 40, 0, 14) * (stand ? 0 : 1), k) * (tv?.zoom ?? 1);
    }
    const set = !this.toss && (this.state === "news" || (this.state === "tv" && this.shot.still)); if (set && this.stood) { V.copy(this.tripod[0]); AT.copy(this.tripod[1]); } else if (set) this.tripod = [V.clone(), AT.clone()]; // a camera on its legs
    V.y = Math.max(V.y, height(V.x, V.z) + 0.7); S.shake = damp(S.shake, 0, 2.4, dt); const still = calm ? 0.25 : 1, a = (S.shake * 0.26 + (this.state === "chase" || this.state === "tv" ? clamp((this.wind ?? 0) / 60, 0, 1) * 0.05 + (T.jolt ?? 0) * 0.022 : 0)) * still, t = this.time, n = (f, o) => Math.sin(t * f + o) + Math.sin(t * f * 1.73 + o * 2.1) * 0.6; if (a > 0) V.add(W.set(n(23, 0) * a, n(27, 2) * a, n(21, 4) * a));
    if (this.snap) { cam.position.copy(V); S.fov = fov; this.snap = false; } else { cam.position.x = V.x; cam.position.z = V.z; cam.position.y = damp(cam.position.y, V.y, this.toss ? 30 : 11, dt); } S.fov = damp(S.fov, fov, 5, dt); if (Math.abs(cam.fov - S.fov) > 0.01) cam.fov = S.fov; cam.updateProjectionMatrix(); cam.up.set(calm ? 0 : n(1.9, 1) * 0.004 + a * n(9, 3) * 0.12, 1, 0); cam.lookAt(AT); cam.updateMatrixWorld(true); if (set && !this.stood) { this.stood = true; this.anchor.stand(cam, tall); } this.anchor.update(dt, sound.talk > 0);
  }
  draw() { this.r.info.reset(); this.air.least = this.state === "tv" && this.shot.spot ? 95 : 16; this.air.render(this.cam); this.post.render(this.scene, this.cam); if (this.state === "chase") this.hud(); }

  // ---- the display ----
  wants() { const s = this.season, c = this.c; const row = (t, ok) => { const l = document.createElement("li"); l.textContent = t; l.className = ok ? "ok" : ""; return l; }, more = [...c.got].filter((id) => !s.want.includes(id)).length; $("wants").replaceChildren(...s.want.map((id) => row(nameOf(id), c.got.has(id))), ...(more ? [row(`${more} more`, true)] : [])); }
  hud() {
    const c = this.c, T = this.truck, set = (id, t) => { const e = typeof id === "string" ? $(id) : id; if (e.textContent !== t) e.textContent = t; }, g = Math.max(0, this.tor.gap(T.x, T.z)); $("cam").classList.toggle("on", this.film); $("t-film").classList.toggle("on", this.film); if (this.film) { set("clock", clock(c.held) + "." + Math.floor((c.held * 10) % 10)); set("mult", "x" + c.steady.toFixed(1)); $("hold").firstChild.style.width = ((c.steady - 1) / 2) * 100 + "%"; }
    this.hudT = (this.hudT ?? 0) + 1; if (this.hudT % 4) return; set("count", thousands(c.viewers)); set("v-word", word(c.viewers)); set("left", clock(Math.max(0, c.t)) + " left"); $("left").classList.toggle("end", c.t < 20); const far = $("far"); set(far.firstChild, Math.round(g / 5) * 5 + " m"); set(far.lastChild, c.dare ? "Dare met" : `Dare: ${this.season.dare} m`); far.classList.toggle("hot", g < 100); far.classList.toggle("met", c.dare); set($("speed").firstChild, String(Math.round(this.toss ? 0 : T.v * 3.6))); $("arm").firstChild.style.width = T.armour + "%"; $("arm").classList.toggle("low", T.armour < 35); this.radar.draw(T, this.tor, this.season.dare);
  }
  ui() { for (const b of root.querySelectorAll(".snd")) b.textContent = save.sound ? "Sound on" : "Sound off"; for (const b of root.querySelectorAll(".tone")) b.textContent = "Reporter: " + (save.tone ? "serious" : "funny"); $("b-gfx").textContent = "Graphics: " + (save.quality < 0 ? "auto" : LEVELS[save.quality].name.toLowerCase()); $("best").textContent = save.best ? "Best season: " + views(save.best) : ""; $("lead").textContent = host.chat?.on ? "Drive at the tornado, film it and get out. The assistant in this chat is your TV producer, and it always wants you closer." : "Drive at the tornado, film it and get out. Your producer always wants you closer."; $("exit").hidden = !host.exit; $("full").hidden = !host.setFull; }
  bind() {
    const ac = (this.ac = new AbortController()), o = { signal: ac.signal }, on = (id, f) => $(id).addEventListener("click", () => { sound.start(); f(); }, o), view = $("view"), USE = ["Space", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"];
    on("start", () => this.begin()); on("send", () => this.send()); on("again", () => { this.send(); }); on("roll", () => this.roll()); on("n-roll", () => this.roll()); on("tv-skip", () => { sound.play("tap"); this.aired(); }); on("skip", () => this.answered(this.pack, null)); on("next", () => this.next()); on("resume", () => this.resume()); on("quit", () => this.menu()); on("b-pause", () => this.pause()); $("exit").addEventListener("click", () => host.exit?.(), o); on("full", () => host.setFull?.(!this.full)); on("b-gfx", () => { save.quality = save.quality >= 2 ? -1 : save.quality + 1; this.auto = save.quality < 0; this.fps30 = false; keep(); this.setLevel(this.auto ? (phone() ? 1 : 2) : save.quality); this.ui(); }); for (const b of root.querySelectorAll(".tone")) b.addEventListener("click", () => { save.tone = 1 - save.tone; sound.start(); sound.play("tap"); keep(); this.ui(); }, o); for (const b of root.querySelectorAll(".snd")) b.addEventListener("click", () => { save.sound = !save.sound; sound.setOn(save.sound); sound.start(); keep(); this.ui(); }, o);
    addEventListener("keydown", (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; const btn = root.activeElement?.tagName === "BUTTON"; if (e.code === "KeyP" || e.code === "Escape") { if (this.state === "chase") this.pause(); else if (this.state === "pause") this.resume(); return; } if (this.state !== "chase") { if (!e.repeat && (e.code === "Enter" || e.code === "Space") && !btn && (root.activeElement || document.activeElement === document.body)) { const b = { menu: "start", cut: $("roll").className === "go" ? "roll" : "send", tv: "tv-skip", news: "next", pause: "resume" }[this.state]; if (b && this.time - (this.since ?? 0) > 0.4) { e.preventDefault(); $(b).click(); } } return; } if (USE.includes(e.code)) e.preventDefault(); this.keys[e.code] = true; }, o);
    addEventListener("keyup", (e) => { this.keys[e.code] = false; }, o); const lost = () => { this.pause(true); sound.hush(true); }; addEventListener("blur", () => { this.keys = {}; }, o); document.addEventListener("visibilitychange", () => (document.hidden ? lost() : (sound.hush(false), (this.lastT = 0))), o);
    view.addEventListener("pointerdown", (e) => { if (this.state !== "chase" || this.stick.on) return; e.preventDefault(); box.querySelector(":focus")?.blur?.(); this.stick = { on: true, id: e.pointerId, from: e.clientX, x: 0 }; view.setPointerCapture?.(e.pointerId); const b = box.getBoundingClientRect(), s = $("stick"); s.hidden = false; s.style.left = e.clientX - b.left + "px"; s.style.top = e.clientY - b.top + "px"; s.firstChild.style.transform = ""; }, o);
    view.addEventListener("pointermove", (e) => { const s = this.stick; if (!s.on || e.pointerId !== s.id) return; const d = clamp((e.clientX - s.from) / 52, -1, 1); s.x = Math.sign(d) * Math.pow(Math.abs(d), 1.35); $("stick").firstChild.style.transform = `translateX(${d * 44}px)`; }, o); const up = (e) => { if (this.stick.on && e.pointerId === this.stick.id) { this.stick = { on: false, x: 0 }; $("stick").hidden = true; } }; for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) view.addEventListener(n, up, o);
    for (const [id, k] of [["t-film", "tFilm"], ["t-brake", "tBrake"]]) { const b = $(id); b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); this[k] = true; }, o); for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(n, () => { this[k] = false; }, o); } box.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    view.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (!this.gone) host.failed?.(new Error("The graphics stopped.")); }, o);
  }
  setFull(on) { this.full = on; $("full").textContent = on ? "Leave full screen" : "Full screen"; }
  destroy() { this.gone = true; this.ac.abort(); this.sizer.disconnect(); clearTimeout(this.sayT); try { sound.ac?.close(); } catch {} this.r.dispose(); this.r.forceContextLoss(); }
}

export function mount(el, page = {}) {
  host = page; load(); root = el.shadowRoot || el.attachShadow({ mode: "open" }); const style = document.createElement("style"); style.textContent = CSS; box = document.createElement("div"); box.id = "sc"; box.dataset.state = "load"; box.innerHTML = HTML; root.replaceChildren(style, box);
  const faces = (host.fonts || []).map(([family, weight, src]) => { const f = new FontFace(family, src, { weight }); document.fonts.add(f); return f.load().catch(() => {}); }); sound = new Sound(); sound.on = save.sound; let game = null, gone = false, full = false;
  Promise.race([Promise.all(faces), new Promise((r) => setTimeout(r, 1500))]).then(() => setTimeout(() => {
    if (gone) return; try { game = new Game(); game.setFull(full); if (params.has("debug")) window.game = game; $("load").remove(); requestAnimationFrame((t) => game.frame(t)); } catch (e) { console.error(e); if (host.failed) host.failed(e); }
  }, 30));
  return { destroy() { gone = true; game?.destroy(); root.replaceChildren(); }, setFull(on) { full = on; game?.setFull(on); } };
}
