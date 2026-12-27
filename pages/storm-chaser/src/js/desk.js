// The TV desk: the shots it can ask for, what the producer says on the radio, and the headlines it writes where no
// assistant plays the producer. What comes back from a chat is checked here before the game uses any of it.
export const SHOTS = [
  { id: "wide", name: "Whole funnel", how: "Film it from 400 to 1,000 m for 4 seconds" },
  { id: "close", name: "Close pass", how: "Film from under 130 m for 2 seconds" },
  { id: "farm", name: "Farm torn apart", how: "Be filming when it hits a farm" },
  { id: "power", name: "Power flash", how: "Be filming when it cuts a power line" },
  { id: "bolt", name: "Lightning strike", how: "Be filming when lightning hits" },
  { id: "path", name: "In its path", how: "Film from right in front of it, under 350 m, for 3 seconds" },
  { id: "speed", name: "Full speed", how: "Film at 90 km/h or more for 3 seconds" },
];
export const FIRST = { want: ["bolt", "wide"], dare: 250 };
const plain = (t) => String(t).toLowerCase().replace(/[^a-z]/g, "");
/** Picks and a distance as the desk's next wishes: known shots only, two of them, and a distance that can be driven. */
export function wishes(answer, round, rand) {
  const want = []; for (const p of answer?.picks ?? []) { const s = SHOTS.find((x) => plain(x.name) === plain(p)); if (s && !want.includes(s.id) && want.length < 2) want.push(s.id); }
  const spare = SHOTS.map((s) => s.id).filter((s) => !want.includes(s)); while (want.length < 2) want.push(spare.splice(Math.floor(rand() * spare.length), 1)[0]);
  const n = Number(answer?.number), dare = Number.isFinite(n) && answer?.number !== null ? Math.max(60, Math.min(400, Math.round(n / 10) * 10)) : [250, 180, 120][Math.min(2, round)]; return { want, dare };
}
const LINES = {
  start: ["You're live. Find me that funnel.", "Storm Desk to truck: go, go, go!", "Every other channel is showing golf. Win this."],
  far: ["I can barely see it. Get closer!", "My aunt has better footage. She's in Belgium.", "Is that a tornado or a smudge?"],
  film: ["Now that is television.", "Hold it steady... steady...", "The switchboard is on fire. Keep rolling!"],
  close: ["Too close! No, wait. Stay. Stay!", "Legal is calling. I'm not picking up.", "I can hear it through the phone!"],
  dare: ["You did it! You absolute maniac!", "That's the distance I asked for. Raise is in the post."],
  farm: ["The barn! Tell me you got the barn!", "There goes the farm. Keep rolling!"], power: ["Power flash! Beautiful!", "Lights out for the whole county!"], bolt: ["Did you SEE that bolt?", "Lightning! On camera! Marry me!"],
  hit: ["What was that noise?", "Was that a cow or a door?", "That's coming out of your pay."], quiet: ["Why is my screen black? Film it!", "You are not there for the scenery. Camera on!"],
  late: ["Thirty seconds. Give me an ending!", "It's roping out. One last shot!"], gone: ["Hello? Hello?! ...Keep filming if you can hear me!"],
};
let last = ""; export function line(kind) { const l = LINES[kind].filter((x) => x !== last); return (last = l[Math.floor(Math.random() * l.length)] ?? LINES[kind][0]); }
/** What the producer wrote: the headline, and after a slash what the reporter says. */
export function spoken(say) { const t = String(say ?? "").replace(/\s+/g, " ").trim(), i = t.search(/ [/|] /); return i < 1 ? [t.slice(0, 120), ""] : [t.slice(0, i).trim(), t.slice(i).replace(/^[ /|]+/, "").replace(/^["\u201c]|["\u201d]$/g, "").trim()]; }
/** A headline from what happened, for the website. */
export function headline(f, rand) {
  const any = (l) => l[Math.floor(rand() * l.length)];
  if (f.last) return any(f.total > 9000 ? ["Local driver out-rates the World Cup from inside a cloud", "Weather quits, cites hostile media attention"] : f.total > 4000 ? ["Three storms, one truck, zero common sense: the nation watched", "Insurance company names new disease after our driver"] : ["Brave crew films sky, sky mostly unimpressed", "Season ends as truck runs out of road and ideas"]);
  if (f.thrown) return any(["Our reporter is now reporting from two counties over", "Truck achieves flight, asks for window seat", "Exclusive: what a tornado looks like from the wrong side"]);
  if (f.got.includes("farm")) return any(["Barn leaves home without saying goodbye", "Farmer's roof now available in four counties", "Tractor seen overtaking police car, vertically"]);
  if (f.near < 70) return any(["Tornado files restraining order against news truck", "Driver close enough to read tornado's name tag"]);
  if (f.got.includes("power")) return any(["Tornado turns off lights, forgets to pay bill", "County goes dark; candle shop owner arrested for smiling"]);
  if (f.got.includes("bolt")) return any(["Sky takes selfie with flash on", "Lightning strikes once, demands royalties"]);
  if (f.viewers < 300) return any(["Tornado spotted, allegedly, by someone, somewhere", "Experts confirm: that was a cloud"]);
  return any(["Giant spinning thing spins giantly", "Wind arrives early, stays for dinner", "Tornado declines to comment, throws fence"]);
}
/** The numbers of a finished chase that travel through the chat, and back: enough to show its best shot again. */
export function pack(c) { const p = (v) => Math.round(v + 50000); return [2, c.seed, c.round, Math.round(c.total), c.mask, p(c.shot.x), p(c.shot.z), Math.round((((c.shot.yaw % 6.28318) + 6.28318) % 6.28318) * 1000), p(c.shot.tx), p(c.shot.tz), Math.round(c.shot.t * 10), Math.max(0, Math.round(c.near)), c.dare, Math.round(c.viewers), c.shot.age >= 0 ? Math.round(c.shot.age * 10) + 1 : 0, c.thrown ? 1 : 0]; }
export function open(k) {
  if (!Array.isArray(k) || k.length !== 16 || k[0] !== 2 || k.some((n) => !Number.isInteger(n) || n < 0) || k[2] > 2 || k[1] > 999999 || k[4] > 127 || k[7] > 6300 || [5, 6, 8, 9].some((i) => k[i] > 100000) || k[10] > 1500 || k[3] > 999999 || k[13] > 999999) return null;
  return { seed: k[1], round: k[2], total: k[3], mask: k[4], shot: { x: k[5] - 50000, z: k[6] - 50000, yaw: k[7] / 1000, tx: k[8] - 50000, tz: k[9] - 50000, t: k[10] / 10, age: k[14] ? Math.min(30, (k[14] - 1) / 10) : -1 }, near: Math.min(9999, k[11]), dare: k[12], viewers: k[13], thrown: k[15] === 1 };
}
export const gotOf = (mask) => SHOTS.filter((_, i) => mask & (1 << i)).map((s) => s.id);
export const nameOf = (id) => SHOTS.find((s) => s.id === id)?.name ?? "";
