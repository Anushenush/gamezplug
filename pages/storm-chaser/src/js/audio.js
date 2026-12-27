// All sound is made here: the freight-train roar of the tornado, wind, rain, a diesel engine, thunder, and the radio.
import { clamp } from "./util.js";
export class Sound {
  on = true;
  start() {
    try { window.speechSynthesis?.getVoices(); } catch {} // the list of voices comes a moment after the first ask
    if (this.ac) return this.wake(); const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; let ac; try { ac = this.ac = new AC(); } catch { return; } this.wake();
    this.out = ac.createDynamicsCompressor(); this.master = ac.createGain(); this.master.gain.value = this.on ? 0.9 : 0; this.out.connect(this.master).connect(ac.destination);
    const n = ac.sampleRate * 3, b = this.noise = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = l * 0.985 + w * 0.05; d[i] = l * 1.5 + w * 0.10; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); }
    const g = (v, to = this.out) => { const x = ac.createGain(); x.gain.value = v; x.connect(to); return x; }, loop = (type, f, q, to, rate = 1) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = 3 - 4000 / ac.sampleRate; s.playbackRate.value = rate; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl).connect(to); s.start(0, Math.random() * 2); return fl; };
    this.pan = ac.createStereoPanner?.(); this.pan?.connect(this.out); const P = this.pan ?? this.out; this.roar = g(0, P); this.roarF = loop("lowpass", 160, 0.9, this.roar, 0.6); this.howl = g(0, P); this.howlF = loop("bandpass", 420, 3, this.howl); this.beat = ac.createOscillator(); this.beat.frequency.value = 5.3; const bg = this.beatG = g(0, this.roar.gain); this.beat.connect(bg); this.beat.start();
    this.wind = g(0); this.windF = loop("bandpass", 700, 0.7, this.wind); this.rain = g(0); loop("highpass", 3200, 0.3, this.rain); this.tyre = g(0); this.tyreF = loop("bandpass", 260, 0.8, this.tyre);
    this.eng = g(0); const lp = this.engF = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 300; lp.connect(this.eng); this.osc = [["sawtooth", 1, 0.5], ["square", 0.5, 0.3], ["sawtooth", 2.02, 0.16]].map(([type, r, v]) => { const o = ac.createOscillator(); o.type = type; o.connect(g(v, lp)); o.start(); return { o, r }; });
  }
  /** near: 0 to 1, side: -1 to 1, wind in m/s, speed in m/s, rough 0 to 1, gas 0 to 1, wet 0 to 1, vol: 0 in menus to 1. */
  update({ near, side, wind, speed, rough, gas, wet, vol }) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime, set = (p, v, k = 0.12) => p.setTargetAtTime(v, t, k), gear = speed < 9 ? speed / 9 : speed < 19 ? 0.45 + (speed - 9) / 18 : speed < 30 ? 0.5 + (speed - 19) / 21 : 0.55 + (speed - 30) / 26, f = 34 + gear * 52;
    set(this.roar.gain, (0.12 + near * near * 1.7) * vol); set(this.beatG.gain, near * near * 0.5 * vol); set(this.roarF.frequency, 90 + near * 260); set(this.howl.gain, near * near * near * 0.9 * vol); set(this.howlF.frequency, 300 + near * 380); if (this.pan) set(this.pan.pan, clamp(side, -1, 1) * 0.7);
    set(this.wind.gain, (0.06 + clamp(wind / 60, 0, 1) * 0.7 + (speed / 41) ** 2 * 0.22) * vol); set(this.windF.frequency, 420 + wind * 14 + speed * 9); set(this.rain.gain, wet * 0.22 * vol); set(this.tyre.gain, ((speed / 41) * 0.2 + rough * clamp(speed / 20, 0, 1) * 0.6) * vol); set(this.tyreF.frequency, 150 + speed * 9);
    for (const { o, r } of this.osc) set(o.frequency, f * r, 0.08); set(this.engF.frequency, 220 + gear * 420 + gas * 260); set(this.eng.gain, (0.05 + 0.07 * gas) * vol);
  }
  tone(f0, f1, dur, vol, type = "sine", at = 0, lp = 0) { const ac = this.ac; if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); if (lp) { const f = ac.createBiquadFilter(); f.frequency.value = lp; o.connect(f).connect(g); } else o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02); }
  hiss(f, f1, dur, vol, at = 0, q = 0.8, up = 0.004) { const ac = this.ac; if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = this.noise; s.loop = true; b.type = "bandpass"; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + up); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.05); }
  play(n, d = 0) {
    if (!this.ac) return; if (n === "thunder") { const v = clamp(1.7 - d / 900, 0.3, 1.6), at = d / 340; if (d < 500) this.hiss(2400, 300, 0.25, v * 1.2, at); for (let i = 0; i < 4; i++) this.hiss(150 - i * 16, 45, 1.4 + i * 0.8, v * (1.6 - i * 0.3), at + 0.08 + i * (0.24 + Math.random() * 0.3), 0.6, 0.05); }
    else if (n === "farm") { for (let i = 0; i < 9; i++) this.hiss(500 + Math.random() * 1600, 200, 0.16 + Math.random() * 0.25, 0.9, i * 0.13 + Math.random() * 0.1, 1.6); this.hiss(160, 60, 2.4, 1.6, 0, 0.7, 0.1); } else if (n === "power") { this.tone(120, 60, 0.5, 0.5, "sawtooth", 0, 1400); this.hiss(3800, 900, 0.35, 1.3); this.hiss(200, 50, 0.7, 1.4); }
    else if (n === "hit") { this.hiss(700, 120, 0.25, 1.6); this.tone(150, 45, 0.22, 0.6, "square", 0, 700); } else if (n === "glass") { this.hiss(5200, 2600, 0.3, 0.9, 0, 2); } else if (n === "rec") { this.tone(980, 980, 0.07, 0.14, "square", 0, 2400); this.tone(1470, 1470, 0.09, 0.12, "square", 0.08, 2600); } else if (n === "cut") this.tone(700, 460, 0.1, 0.12, "square", 0, 1800);
    else if (n === "radio") { this.hiss(2600, 2200, 0.09, 0.6); this.tone(1180, 1180, 0.05, 0.05, "square", 0.08, 2200); } else if (n === "shot") [0, 4, 7, 12].forEach((k, i) => this.tone(523 * 2 ** (k / 12), 523 * 2 ** (k / 12), 0.28, 0.16, "triangle", i * 0.07)); else if (n === "tap") this.tone(560, 700, 0.05, 0.1, "triangle");
    else if (n === "news") { [[0, 392], [0.16, 392], [0.32, 523], [0.62, 466], [0.78, 523]].forEach(([t, f]) => { this.tone(f, f, 0.3, 0.14, "sawtooth", t, 1600); this.tone(f / 2, f / 2, 0.34, 0.16, "sawtooth", t, 900); }); this.hiss(120, 60, 1.2, 0.9); } else if (n === "siren") this.tone(470, 640, 2.4, 0.05, "sawtooth", 0, 900);
  }
  /** Says a line with a voice this device has itself, if it has one. `talk` counts down either way: the time to read it. */
  speak(text) {
    this.quiet(); this.talk = 1.2 + text.length * 0.066; const S = window.speechSynthesis; if (!this.on || !S || !window.SpeechSynthesisUtterance) return;
    try { const v = S.getVoices().filter((x) => x.localService && /^en/i.test(x.lang)); if (!v.length) return; const u = (this.u = new SpeechSynthesisUtterance(text)); u.voice = v.find((x) => /samantha|zira|female|aria|karen/i.test(x.name)) ?? v.find((x) => /en.us/i.test(x.lang)) ?? v[0]; u.lang = u.voice.lang; u.rate = 1.08; u.onstart = () => { if (this.u === u) this.talk = 14; }; u.onend = () => { if (this.u === u) this.talk = 0.3; }; S.speak(u); } catch {}
  }
  quiet() { this.talk = 0; this.u = null; try { window.speechSynthesis?.cancel(); } catch {} }
  setOn(v) { this.on = v; if (!v) this.quiet(); if (this.ac) this.master.gain.setTargetAtTime(v ? 0.9 : 0, this.ac.currentTime, 0.03); }
  wake() { this.ac.resume()?.catch(() => {}); }
  hush(v) { if (v) this.quiet(); if (this.ac) v ? this.ac.suspend()?.catch(() => {}) : this.wake(); }
}
