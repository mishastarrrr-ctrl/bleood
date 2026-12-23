// Fish Run: slide the seal, catch fish, dodge urchins.
import { h, store, clamp } from "../util.js";
import { openWindow, focusedWindow } from "../wm.js";

const FISH = ["#d3ae6b", "#5b93a8", "#7ba39b", "#c98fa0"];
const W = 480;
const H = 560;
const FLOOR = H - 26;

export default () => {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const canvas = h("canvas.game", { width: W * dpr, height: H * dpr, tabIndex: 0, "aria-label": "Fish Run. Move with the mouse or the arrow keys." });
  const g = canvas.getContext("2d");
  g.scale(dpr, dpr);
  const seal = new Image();
  seal.src = "/img/seal-sm.webp";
  const card = h("div.game-card");
  const held = new Set();
  let s = null;
  let last = 0;
  let raf = 0;

  const reset = () => ({ x: W / 2, to: W / 2, lean: 0, score: 0, lives: 3, t: 0, next: 0.5, things: [], bits: [], hurt: 0 });
  function begin() {
    s = reset();
    card.hidden = true;
    last = performance.now();
    canvas.focus();
  }
  function showCard(title, text, button) {
    card.replaceChildren(h("h2", title), h("p", text), h("button.btn.main", { onclick: begin }, button));
    card.hidden = false;
  }
  function over() {
    const best = store.get("fish-best", 0);
    const { score } = s;
    s = null;
    if (score > best) store.set("fish-best", score);
    showCard(`${score} fish`, score > best ? "That's a new best. The seal is very full." : `Your best is ${best}.`, "Play again");
  }

  function step(dt) {
    s.t += dt;
    if (held.size) s.to = clamp(s.to + ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * 560 * dt, 50, W - 50);
    const dx = (s.to - s.x) * Math.min(1, dt * 12);
    s.x += dx;
    s.lean += (clamp(dx * 0.03, -0.22, 0.22) - s.lean) * Math.min(1, dt * 10);
    s.hurt = Math.max(0, s.hurt - dt);
    s.next -= dt;
    if (s.next <= 0) {
      s.next = Math.max(0.28, 0.95 - s.t * 0.011) * (0.7 + Math.random() * 0.6);
      const bad = Math.random() < Math.min(0.42, 0.14 + s.t * 0.004);
      s.things.push({ bad, x: 30 + Math.random() * (W - 60), y: -24, v: 150 + s.t * 3.2 + Math.random() * 70, spin: Math.random() * 6, turn: (Math.random() - 0.5) * 4, c: FISH[(Math.random() * FISH.length) | 0] });
    }
    for (const f of s.things) {
      f.y += f.v * dt;
      f.spin += f.turn * dt;
      if (Math.abs(f.x - s.x) < 52 && f.y > FLOOR - 104 && f.y < FLOOR - 14) {
        f.gone = true;
        if (f.bad) { s.lives--; s.hurt = 0.5; } else s.score++;
        for (let i = 0; i < 8; i++) s.bits.push({ x: f.x, y: f.y, vx: (Math.random() - 0.5) * 240, vy: -Math.random() * 220, life: 0.5, c: f.bad ? "#c4160e" : f.c });
      }
    }
    s.things = s.things.filter((f) => !f.gone && f.y < H + 30);
    for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 700 * dt; b.life -= dt; }
    s.bits = s.bits.filter((b) => b.life > 0);
    if (s.lives <= 0) over();
  }

  function fish(f) {
    g.save();
    g.translate(f.x, f.y);
    if (f.bad) {
      g.rotate(f.spin);
      g.strokeStyle = "#2b2030";
      g.lineWidth = 3;
      g.lineCap = "round";
      for (let i = 0; i < 12; i++) {
        g.rotate(Math.PI / 6);
        g.beginPath();
        g.moveTo(0, 8);
        g.lineTo(0, 20);
        g.stroke();
      }
      g.fillStyle = "#4a2f49";
      g.beginPath();
      g.arc(0, 0, 11, 0, 7);
      g.fill();
    } else {
      g.rotate(Math.PI / 2 + Math.sin(f.spin) * 0.35);
      g.fillStyle = f.c;
      g.beginPath();
      g.ellipse(0, 0, 18, 9, 0, 0, 7);
      g.moveTo(-14, 0);
      g.lineTo(-27, -10);
      g.lineTo(-27, 10);
      g.fill();
      g.fillStyle = "#1c2229";
      g.beginPath();
      g.arc(10, -2, 2, 0, 7);
      g.fill();
    }
    g.restore();
  }

  function draw() {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#9fb0c1");
    sky.addColorStop(0.72, "#d9e3ec");
    sky.addColorStop(1, "#f2f7fa");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#6f9fb8";
    g.fillRect(0, H * 0.62, W, 10);
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(0, FLOOR - 16);
    g.quadraticCurveTo(W * 0.3, FLOOR - 30, W * 0.55, FLOOR - 16);
    g.quadraticCurveTo(W * 0.8, FLOOR - 6, W, FLOOR - 20);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    const st = s || { x: W / 2, lean: 0, things: [], bits: [], hurt: 0 };
    st.things.forEach(fish);
    if (seal.complete && seal.naturalWidth) {
      g.save();
      g.translate(st.x + (st.hurt ? Math.sin(st.hurt * 70) * 5 : 0), FLOOR + 6);
      g.rotate(st.lean);
      if (st.hurt) g.filter = "saturate(.3) brightness(.8)";
      g.drawImage(seal, -66, -124, 132, 123);
      g.restore();
    }
    for (const b of st.bits) {
      g.globalAlpha = Math.max(0, b.life * 2);
      g.fillStyle = b.c;
      g.fillRect(b.x - 3, b.y - 3, 6, 6);
    }
    g.globalAlpha = 1;
    if (s) {
      g.fillStyle = "#1c2229";
      g.font = '700 22px "Onest", sans-serif';
      g.fillText(`${s.score} fish`, 18, 36);
      g.textAlign = "right";
      g.fillText(`${s.lives} ${s.lives === 1 ? "life" : "lives"}`, W - 18, 36);
      g.textAlign = "left";
    }
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    if (s && focusedWindow() === win) step(dt); // pauses when you look away
    draw();
  }

  canvas.onpointermove = canvas.onpointerdown = (e) => {
    if (!s) return;
    const box = canvas.getBoundingClientRect();
    s.to = clamp(((e.clientX - box.left) / box.width) * W, 50, W - 50);
  };
  const win = openWindow({ app: "fish", title: "Fish Run", w: 420, h: 540, minW: 280, minH: 360, content: h("div.game-box", canvas, card) });
  win.el.addEventListener("keydown", (e) => {
    if (e.key.startsWith("Arrow") && s) { e.preventDefault(); held.add(e.key); }
  });
  win.el.addEventListener("keyup", (e) => held.delete(e.key));
  win.on("close", () => cancelAnimationFrame(raf));
  showCard("Fish Run", "Catch the fish. Dodge the urchins. Move with your mouse, finger or arrow keys.", "Play");
  raf = requestAnimationFrame(loop);
  return win;
};
