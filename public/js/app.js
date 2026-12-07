// Home page: live hero board, profile links, last assessment result, reveal on scroll.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;

/* ---------- Hero board: plays a short game on a loop ---------- */
(function heroBoard() {
  const el = $("#heroBoard");
  const LINE = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4", "e5d4", "c3d4", "c5b4", "b1c3", "f6e4", "e1g1", "e4c3", "b2c3", "b4c3", "d1b3", "d7d5", "c4d5", "e8g8", "d5f7", "g8h8"];
  let s, i = 0, last = [];
  const draw = () => {
    el.innerHTML = s.b.map((p, k) => {
      const r = k >> 3, c = k & 7, hl = last.includes(k) ? " hl" : "";
      return `<div class="${(r + c) % 2 ? "dark" : "light"}${hl}">${p ? pieceHTML(p) : ""}</div>`;
    }).join("");
  };
  const reset = () => { s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"); i = 0; last = []; draw(); };
  const step = () => {
    if (i >= LINE.length) { setTimeout(() => { reset(); setTimeout(step, 1400); }, 2600); return; }
    const u = LINE[i++], m = Chess.legal(s).find((x) => Chess.name(x.from) + Chess.name(x.to) === u);
    if (!m) return reset();
    s = Chess.make(s, m); last = [m.from, m.to]; draw();
    setTimeout(step, 1300);
  };
  reset();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(step, 1200);
})();

/* ---------- Profile links (USCF, FIDE...) ---------- */
(function profileLinks() {
  const L = SITE.links || {}, names = { uscf: "US Chess (USCF)", fide: "FIDE", chesscom: "Chess.com", lichess: "Lichess" };
  const items = Object.keys(names).filter((k) => /^https?:\/\//.test(L[k] || ""));
  if (!items.length) return;
  const box = $("#profileLinks");
  box.innerHTML = items.map((k) => `<a href="${L[k]}" target="_blank" rel="noopener">${names[k]} profile</a>`).join("");
  box.hidden = false;
})();

/* ---------- Last assessment result on the ladder ---------- */
let saved = null;
try { saved = JSON.parse(localStorage.getItem("cc-assessment") || "null"); } catch (e) {}
if (saved && LEVELS.includes(saved.level)) {
  $("#lastResult").innerHTML = `Your last result: <b>${saved.level}</b>. <a href="assessment.html">Take it again</a>`;
  const idx = LEVELS.indexOf(saved.level);
  const rungs = [...$$(".ladder-group.beg .rungs span")].reverse().concat([...$$(".ladder-group.int .rungs span")].reverse(), [...$$(".ladder-group.adv .rungs span")].reverse());
  if (rungs[idx]) rungs[idx].classList.add("you");
}

/* ---------- Reveal on scroll ---------- */
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: .12 });
  $$(".card, .price, .plan, .policy, .about-card, .assess-steps > div, .ladder-group").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
}
