// Home page: menu, live hero board, profile links, level select, booking form.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;

/* ---------- Site name ---------- */
if (SITE.name !== "Chess Coaching") {
  $$(".site-name").forEach((el) => (el.textContent = SITE.name));
  document.title = document.title.replace("Chess Coaching", SITE.name);
}

/* ---------- Menu ---------- */
const toggle = $(".nav-toggle"), links = $(".nav-links");
toggle.addEventListener("click", () => {
  const open = links.classList.toggle("open");
  toggle.setAttribute("aria-expanded", open);
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
});
$$(".nav-links a").forEach((a) => a.addEventListener("click", () => { links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }));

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

/* ---------- Levels in the booking form, last assessment result ---------- */
const levelSelect = $("#levelSelect");
levelSelect.innerHTML = ["Not sure yet", ...LEVELS].map((l) => `<option>${l}</option>`).join("");
let saved = null;
try { saved = JSON.parse(localStorage.getItem("cc-assessment") || "null"); } catch (e) {}
if (saved && LEVELS.includes(saved.level)) {
  levelSelect.value = saved.level;
  $("#lastResult").innerHTML = `Your last result: <b>${saved.level}</b>. <a href="assessment.html">Take it again</a>`;
  const idx = LEVELS.indexOf(saved.level);
  const rungs = [...$$(".ladder-group.beg .rungs span")].reverse().concat([...$$(".ladder-group.int .rungs span")].reverse(), [...$$(".ladder-group.adv .rungs span")].reverse());
  if (rungs[idx]) rungs[idx].classList.add("you");
}

/* ---------- Price buttons fill in the lesson length ---------- */
$$("[data-length]").forEach((a) => a.addEventListener("click", () => { $("#lengthSelect").value = a.dataset.length; }));

/* ---------- Booking form (opens the visitor's email app) ---------- */
$("#bookForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target), get = (k) => (f.get(k) || "").toString().trim();
  const lines = [`Name: ${get("name")}`, `Email: ${get("email")}`, `Lesson length: ${get("length")}`, `Level: ${get("level")}`, `Best times: ${get("times") || "-"}`];
  if (saved && saved.level) lines.push(`Assessment: ${saved.level} (puzzles ${saved.solved} of ${saved.total}, game: ${saved.game})`);
  lines.push("", get("notes"));
  const subject = `Lesson request: ${get("length")} (${get("name")})`;
  window.location.href = `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
  $("#formMsg").textContent = "Your email app should open with the request ready to send.";
});

/* ---------- Reveal on scroll, footer year ---------- */
$("#year").textContent = new Date().getFullYear();
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: .12 });
  $$(".card, .price, .about-card, .assess-steps > div, .ladder-group").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
}
