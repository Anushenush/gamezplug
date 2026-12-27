function game(ctx) {
  // Storm Chaser is a page game (framework/README.md): the card runs the page in data.txt. This is what plays where a
  // browser cannot start it: the same season seen from above, with the same producer, questions and numbers.
  var kit = ctx.kit, sh = kit.shape, W = 320, H = 360, LONG = 25 * 60, GRID = 480, VIEW = 700;
  var SHOTS = ["Whole funnel", "Close pass", "Farm torn apart", "Power flash", "Lightning strike", "In its path", "Full speed"];
  var STORMS = [{ size: "a thin rope", r: 13, v: 11 }, { size: "a wide stovepipe", r: 38, v: 14 }, { size: "a mile wide wedge", r: 92, v: 16 }];

  function start(rand, saved, info) {
    var chat = (info && info.chat) || {}, k = chat.keep;
    var s = { score: 0, over: false, chat: chat.on === true, seed: kit.int(rand, 0, 999999), round: 0, total: 0, mask: 0, got: 0, want: [4, 0], dare: 250, best: 0, said: "", phase: "chase", wait: 0 };
    // Back from the chat: sixteen numbers, the same as the 3D game's (pages/storm-chaser/src/js/desk.js).
    if (k && k.length === 16 && k[0] === 2 && k[1] <= 999999 && k[2] <= 2 && k[3] <= 999999 && k[4] <= 127) {
      s.seed = k[1];
      s.round = k[2];
      s.total = k[3];
      s.got = k[4];
      s.score = s.total;
      hear(s, chat.answer);
      return s;
    }
    chase(s, rand);
    return s;
  }
  function chase(s, rand) {
    var side = rand() < 0.5 ? -1 : 1;
    s.phase = "chase";
    s.t = LONG;
    s.x = 0;
    s.z = 0;
    s.a = 0;
    s.v = 0;
    s.tx = 420;
    s.tz = side * 480;
    s.ta = side > 0 ? -0.7 : 0.7;
    s.near = 9999;
    s.got = 0;
    s.viewers = 0;
    s.steady = 1;
    s.thrown = false;
    s.met = false;
    s.run = [0, 0, 0, 0, 0, 0, 0];
    s.bolt = 0;
    s.score = s.total;
  }
  function has(mask, i) {
    return Math.floor(mask / Math.pow(2, i)) % 2 === 1;
  }
  function got(s, i) {
    if (has(s.got, i)) return;
    s.got += Math.pow(2, i);
    s.viewers += s.want.indexOf(i) >= 0 ? 300 : 150;
    kit.sfx(s, "coin");
    kit.fx.pop(s, W / 2, 120, SHOTS[i], { colour: "#ffd21f", size: 16 });
  }
  function names(mask) {
    return SHOTS.filter(function (n, i) { return has(mask, i); });
  }
  function cut(s) {
    if (s.thrown) s.viewers = s.viewers / 2;
    s.viewers = Math.round(s.viewers);
    s.total = Math.min(999999, s.total + s.viewers);
    s.score = s.total;
    s.phase = "cut";
  }
  function ask(s) {
    var last = s.round === 2, n = names(s.got), off = function (v) { return Math.round(kit.clamp(v, -49000, 49000) + 50000); }, turn = Math.round((((Math.PI / 2 - s.a) % 6.28318 + 6.28318) % 6.28318) * 1000);
    var v = { chase: s.round + 1, storm: STORMS[s.round].size, got: n, near: s.near > 9000 ? "nowhere near" : Math.round(s.near), viewers: s.viewers, truck: s.thrown ? "thrown by the tornado" : "still in one piece", dare: s.dare, shots: SHOTS, next: STORMS[Math.min(2, s.round + 1)].size, total: s.total, best: n.length ? n : ["Whole funnel"] };
    s.phase = "asked";
    s.wait = 0;
    if (s.chat) kit.chat.ask(s, last ? "final" : "clip", v, [2, s.seed, s.round, s.total, s.got, off(s.x), off(s.z), Math.min(6283, turn), off(s.tx), off(s.tz), 300, Math.min(9999, Math.round(s.near)), s.dare, s.viewers, 0, s.thrown ? 1 : 0]);
  }
  function hear(s, answer) {
    var want = [], i;
    answer = answer || {};
    (answer.picks || []).forEach(function (p) {
      var at = kit.chat.find(SHOTS, p);
      if (at >= 0 && want.indexOf(at) < 0 && want.length < 2) want.push(at);
    });
    for (i = 0; want.length < 2; i++) if (want.indexOf((s.round + 1 + i * 3) % 7) < 0) want.push((s.round + 1 + i * 3) % 7);
    s.want = want;
    s.dare = answer.number === null || answer.number === undefined ? [250, 180, 120][s.round] : Math.round(kit.clamp(Number(answer.number) || 200, 60, 400));
    s.said = String(answer.say || "").split(/ [/|] /)[0] || ["Giant spinning thing spins giantly", "Wind arrives early, stays for dinner", "Weather quits, cites hostile media attention"][s.round];
    s.phase = "news";
    kit.sfx(s, "power");
  }
  function drive(s, input, rand) {
    var kind = STORMS[s.round], road = Math.abs(((s.z % GRID) + GRID) % GRID - GRID / 2) > GRID / 2 - 9 || Math.abs(((s.x % GRID) + GRID) % GRID - GRID / 2) > GRID / 2 - 8;
    var turn = (input.right ? 1 : 0) - (input.left ? 1 : 0), film = input.a, most = road ? 40 : 21, dx, dz, d, g, pull, rate;
    s.t -= 1;
    s.v += ((input.down ? 0 : most) - s.v) * (input.down ? 0.05 : 0.02);
    s.a += turn * 0.022 * Math.min(1, s.v / 8);
    s.x += (Math.cos(s.a) * s.v) / 60;
    s.z += (Math.sin(s.a) * s.v) / 60;
    s.ta += (rand() - 0.5) * 0.05;
    s.tx += (Math.cos(s.ta) * kind.v) / 60;
    s.tz += (Math.sin(s.ta) * kind.v) / 60;
    dx = s.tx - s.x;
    dz = s.tz - s.z;
    d = Math.sqrt(dx * dx + dz * dz) || 1;
    g = d - kind.r;
    pull = Math.min(1, Math.pow((kind.r + 26) / d, 1.6)) * 0.45;
    s.x += (dx / d) * pull;
    s.z += (dz / d) * pull;
    s.gap = g;
    s.film = film;
    s.bolt = s.bolt > 0 ? s.bolt - 1 : 0;
    if (rand() < 0.0025) {
      s.bolt = 14;
      kit.sfx(s, "boom", { pitch: 0.6 });
      if (film) got(s, 4);
    }
    if (g < 3) {
      s.thrown = true;
      kit.sfx(s, "lose");
      kit.fx.shake(s, 10, 0.8);
      return cut(s);
    }
    if (film) {
      s.steady = Math.min(3, s.steady + (road ? 0.0037 : 0.0012));
      rate = 8.5 * Math.pow(kit.clamp(360 / Math.max(g, 14), 0.4, 11), 0.86) * s.steady * [1, 1.25, 1.6][s.round];
      s.viewers += rate / 60;
      s.near = Math.min(s.near, g);
      var ahead = Math.cos(s.ta) * (-dx / d) + Math.sin(s.ta) * (-dz / d);
      [[0, g > 400 && g < 1000, 4], [1, g < 130, 2], [5, ahead > 0.85 && g < 350, 3], [6, s.v > 25, 3]].forEach(function (q) {
        s.run[q[0]] = q[1] ? s.run[q[0]] + 1 : 0;
        if (s.run[q[0]] > q[2] * 60) got(s, q[0]);
      });
      if (g <= s.dare && !s.met) {
        s.met = true;
        s.viewers += Math.round(150 + (400 - s.dare) * 1.1);
        kit.sfx(s, "power");
        kit.fx.pop(s, W / 2, 140, "Dare met", { colour: "#ffffff", size: 16 });
      }
    } else s.steady = 1;
    s.score = s.total + Math.round(s.viewers);
    if (s.t <= 0) cut(s);
  }
  function step(s, input, rand) {
    kit.fx.step(s);
    var go = input.hit.a || input.pointer.hit;
    if (s.phase === "chase") drive(s, input, rand);
    else if (s.phase === "cut") {
      if (go) ask(s);
    } else if (s.phase === "asked") {
      s.wait += 1;
      if (!s.chat && s.wait > 50) hear(s, null);
      else if (s.chat && s.wait > 900 && go) ask(s);
    } else if (go) {
      if (s.round >= 2) {
        s.over = true;
        s.won = s.total > 3000;
      } else {
        s.round += 1;
        chase(s, rand);
      }
    }
    s.status = s.phase === "chase" ? "Dare: film from " + s.dare + " m" : s.phase === "asked" && s.chat ? "The producer answers in the chat below" : "Storm " + (s.round + 1) + " of 3";
    s.time = s.phase === "chase" ? Math.ceil(s.t / 60) : 0;
    return s;
  }
  function lines(out, text, y, size, colour) {
    kit.story.wrap(text, Math.floor(W / (size * 0.56))).slice(0, 5).forEach(function (l, i) { out.push(sh.text(W / 2, y + i * size * 1.2, l, colour, size, "center")); });
  }
  function draw(s) {
    var out = [sh.rect(0, 0, W, H, "#4c5a2c")], k = W / VIEW, i, x, y, cy = H * 0.6;
    if (s.phase === "chase") {
      var gx = Math.floor(s.x / GRID) * GRID, gz = Math.floor(s.z / GRID) * GRID;
      for (i = -2; i <= 3; i++) {
        x = W / 2 + (gx + i * GRID - s.x) * k;
        y = cy + (gz + i * GRID - s.z) * k;
        if ((Math.round(gx / GRID) + i) % 2 === 0) out.push(sh.rect(x, 0, GRID * k, H, "#a58a3c"));
      }
      for (i = -2; i <= 3; i++) out.push(sh.rect(W / 2 + (gx + i * GRID - s.x) * k - 4, 0, 8, H, "#8a7354"), sh.rect(0, cy + (gz + i * GRID - s.z) * k - 5, W, 10, "#34373a"));
      x = W / 2 + (s.tx - s.x) * k;
      y = cy + (s.tz - s.z) * k;
      var r = STORMS[s.round].r * k + 5;
      if (s.film) out.push(["line", W / 2, cy, x, y, "#ffd21f90", 2]);
      out.push(["glow", x, y, r * 4, "#20262a", 0.9]);
      for (i = 0; i < 5; i++) out.push(["circle", x + Math.cos(s.t / 9 + i * 1.3) * r * 0.5, y - Math.sin(s.t / 9 + i * 1.3) * r * 0.5, r * (0.8 - i * 0.12), i % 2 ? "#5b6468" : "#8d979a"]);
      var c = Math.cos(s.a), n = Math.sin(s.a);
      out.push(["poly", "#f4f2ea", W / 2 + c * 11, cy + n * 11, W / 2 - c * 8 - n * 6, cy - n * 8 + c * 6, W / 2 - c * 8 + n * 6, cy - n * 8 - c * 6]);
      if (s.bolt > 0) out.push(sh.rect(0, 0, W, H, "#ffffff30"));
      out.push(sh.rect(0, 0, W, 26, "#0b0f12"), sh.text(10, 14, Math.max(0, Math.round(s.gap || 0)) + " m", "#ffffff", 15, "left"), sh.text(W - 10, 14, s.film ? "REC x" + s.steady.toFixed(1) : "Hold Film", s.film ? "#ff8a7a" : "#ffffff", 15, "right"));
      out.push(sh.rect(0, H - 40, W, 40, "#0b0f12"), sh.text(W / 2, H - 28, "Wanted: " + s.want.map(function (q) { return SHOTS[q]; }).join(", "), "#ffd21f", 12, "center"), sh.text(W / 2, H - 12, "The full 3D chase needs a browser with WebGL 2.", "#ffffff", 11, "center"));
      return kit.fx.draw(s, out);
    }
    out.push(sh.rect(0, 0, W, H, "#1d252a"));
    if (s.phase === "news") {
      out.push(sh.rect(0, 70, W, 26, "#c41d15"), sh.text(W / 2, 84, "BREAKING", "#ffffff", 16, "center"), sh.rect(0, 96, W, 110, "#ffd21f"));
      lines(out, s.said, 116, 18, "#14110a");
      lines(out, s.round >= 2 ? "Season total: " + s.total + " thousand viewers" : "Next: " + STORMS[s.round + 1].size + ". Get " + s.want.map(function (q) { return SHOTS[q]; }).join(" and ") + ", from " + s.dare + " m.", 236, 14, "#ffffff");
      lines(out, s.round >= 2 ? "Film to finish" : "Film to go on", 330, 15, "#ffd21f");
    } else if (s.phase === "cut") {
      lines(out, s.thrown ? "Truck lost. Footage saved." : "Storm " + (s.round + 1) + " in the can", 110, 21, "#ffffff");
      lines(out, s.viewers + " thousand viewers" + (s.thrown ? ", halved" : ""), 160, 17, "#ffd21f");
      lines(out, "On tape: " + (names(s.got).join(", ") || "nothing special"), 200, 13, "#ffffff");
      lines(out, "Film to send it to the studio", 330, 15, "#ffd21f");
    } else lines(out, s.chat && s.wait > 900 ? "No answer? Film sends it again." : "The studio has your footage...", 170, 17, "#ffffff");
    return kit.fx.draw(s, out);
  }
  return {
    width: W, height: H, controls: ["left", "right", "down", "a"], action: "Film", pointer: true,
    help: "Left and right steer, Down brakes, hold Film to film the tornado. Close is worth more. Do not touch it.",
    start: start, step: step, draw: draw,
  };
}
