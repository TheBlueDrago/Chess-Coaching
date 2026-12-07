// Chess Coaching site script: menu, hero board, puzzle trainer, level finder, booking form.

// Change this to the email address that should receive booking requests.
const CONFIG = { email: "coach@example.com" };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ︎ keeps the pieces as text, not colored emoji, on phones.
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;

// "rnbqkbnr/..." -> 8x8 array, row 0 = rank 8
function parseFEN(fen) {
  return fen.split(" ")[0].split("/").map((row) => {
    const out = [];
    for (const ch of row) /\d/.test(ch) ? out.push(...Array(+ch).fill("")) : out.push(ch);
    return out;
  });
}
const sqName = (r, c) => "abcdefgh"[c] + (8 - r);
const sqPos = (n) => [8 - +n[1], "abcdefgh".indexOf(n[0])];

/* ---------- Menu ---------- */
const toggle = $(".nav-toggle"), links = $(".nav-links");
toggle.addEventListener("click", () => {
  const open = links.classList.toggle("open");
  toggle.setAttribute("aria-expanded", open);
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
});
$$(".nav-links a").forEach((a) => a.addEventListener("click", () => {
  links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false");
}));

/* ---------- Hero board ---------- */
(function heroBoard() {
  const b = parseFEN("r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP3PPP/R2QKB1R");
  $("#heroBoard").innerHTML = b.flatMap((row, r) => row.map((p, c) =>
    `<div class="${(r + c) % 2 ? "dark" : "light"}">${p ? pieceHTML(p) : ""}</div>`)).join("");
})();

/* ---------- Puzzle trainer ---------- */
// Moves are in from-to form. White (you) plays the 1st, 3rd... move; the board answers with the 2nd, 4th...
const PUZZLES = [
  { fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w", moves: ["a1a8"], theme: "Back rank",
    task: "White to move and checkmate in one.", hint: "Black's king is trapped behind its own pawns.",
    win: "Checkmate! The rook takes the back rank and the pawns block every escape." },
  { fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w", moves: ["h5f7"], theme: "Weak f7",
    task: "White to move and checkmate in one.", hint: "At the start, f7 is guarded only by Black's king.",
    win: "Checkmate! The queen lands on f7, protected by the bishop on c4." },
  { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w", moves: ["g5f7"], theme: "Smothered mate",
    task: "White to move and checkmate in one.", hint: "Black's own pieces surround the king. Only one piece jumps.",
    win: "Smothered mate! The king is boxed in by its own rook and pawns." },
  { fen: "7k/R7/8/8/8/8/8/1R2K3 w", moves: ["b1b8"], theme: "Two rooks",
    task: "White to move and checkmate in one.", hint: "One rook already guards the 7th rank.",
    win: "Checkmate! One rook guards the 7th rank while the other checks on the 8th." },
  { fen: "r3k3/8/8/1N6/8/8/8/6K1 w", moves: ["b5c7", "e8e7", "c7a8"], theme: "Knight fork",
    task: "White to move and win the rook.", hint: "Find a knight check that also attacks the rook on a8.",
    win: "Fork! The knight checked the king and the rook at the same time, then took the rook." },
  { fen: "8/1q6/8/8/4k3/7B/8/7K w", moves: ["h3g2", "e4e5", "g2b7"], theme: "Skewer",
    task: "White to move and win the queen.", hint: "Check the king along the long diagonal. The queen hides behind it.",
    win: "Skewer! The king had to step aside, and the bishop took the queen behind it." },
];

const boardEl = $("#board");
const pz = { i: 0, board: null, step: 0, sel: null, last: [], solved: new Set(), done: false, busy: false };

function loadPuzzle(i) {
  pz.i = (i + PUZZLES.length) % PUZZLES.length;
  const P = PUZZLES[pz.i];
  Object.assign(pz, { board: parseFEN(P.fen), step: 0, sel: null, last: [], done: false, busy: false });
  $("#pzNum").textContent = `Puzzle ${pz.i + 1} of ${PUZZLES.length}`;
  $("#pzTheme").textContent = P.theme;
  $("#pzTask").textContent = P.task;
  say("", "");
  drawBoard();
}

function drawBoard(extra = {}) {
  boardEl.innerHTML = "";
  pz.board.forEach((row, r) => row.forEach((p, c) => {
    const name = sqName(r, c), btn = document.createElement("button");
    btn.className = `sq ${(r + c) % 2 ? "dark" : "light"}`;
    if (pz.sel === name) btn.classList.add("sel");
    if (pz.last.includes(name)) btn.classList.add("last");
    if (extra.hint === name) btn.classList.add("hint");
    if (extra.wrong === name) btn.classList.add("wrong");
    if (pz.sel && !p && extra.dots?.includes(name)) btn.classList.add("dot");
    btn.dataset.sq = name;
    btn.setAttribute("role", "gridcell");
    btn.setAttribute("aria-label", name + (p ? " " + (p === p.toUpperCase() ? "white " : "black ") + pieceName(p) : ""));
    btn.innerHTML = (c === 0 ? `<span class="coord">${8 - r}</span>` : "") + (p ? pieceHTML(p) : "");
    boardEl.appendChild(btn);
  }));
}
const pieceName = (p) => ({ k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" })[p.toLowerCase()];

function say(text, kind) { const m = $("#pzMsg"); m.textContent = text; m.className = "puzzle-msg " + (kind || ""); }

// Squares a white piece could reach (rough, for the little dots only; the answer check is exact).
function reach(from) {
  const [r, c] = sqPos(from), p = pz.board[r][c].toLowerCase(), out = [];
  const add = (rr, cc) => { if (rr < 0 || rr > 7 || cc < 0 || cc > 7) return false; const t = pz.board[rr][cc];
    if (t && t === t.toUpperCase()) return false; out.push(sqName(rr, cc)); return !t; };
  const slide = (dirs) => dirs.forEach(([dr, dc]) => { let k = 1; while (add(r + dr * k, c + dc * k)) k++; });
  const D = [[1, 1], [1, -1], [-1, 1], [-1, -1]], S = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (p === "r") slide(S); else if (p === "b") slide(D); else if (p === "q") slide([...S, ...D]);
  else if (p === "n") [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([a, b]) => add(r + a, c + b));
  else if (p === "k") [...S, ...D].forEach(([a, b]) => add(r + a, c + b));
  else if (p === "p") { if (!pz.board[r - 1]?.[c]) out.push(sqName(r - 1, c)); [-1, 1].forEach((d) => { const t = pz.board[r - 1]?.[c + d]; if (t && t === t.toLowerCase()) out.push(sqName(r - 1, c + d)); }); }
  return out;
}

function move(from, to) {
  const [fr, fc] = sqPos(from), [tr, tc] = sqPos(to);
  pz.board[tr][tc] = pz.board[fr][fc]; pz.board[fr][fc] = ""; pz.last = [from, to];
}

boardEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".sq"); if (!btn || pz.done || pz.busy) return;
  const name = btn.dataset.sq, [r, c] = sqPos(name), p = pz.board[r][c];
  const isWhite = p && p === p.toUpperCase();
  if (isWhite) { pz.sel = pz.sel === name ? null : name; drawBoard({ dots: pz.sel ? reach(pz.sel) : [] }); return; }
  if (!pz.sel) return;
  tryMove(pz.sel, name);
});

function tryMove(from, to) {
  const P = PUZZLES[pz.i], want = P.moves[pz.step];
  pz.sel = null;
  if (from + to !== want) {
    say("Not quite. Look again.", "bad");
    drawBoard({ wrong: to });
    setTimeout(() => { if (!pz.done) drawBoard(); }, 450);
    return;
  }
  move(from, to); pz.step++;
  if (pz.step >= P.moves.length) return finish();
  say("Good move. Keep going.", "good");
  drawBoard(); pz.busy = true;
  setTimeout(() => {
    const reply = P.moves[pz.step]; move(reply.slice(0, 2), reply.slice(2, 4)); pz.step++; pz.busy = false;
    say("Black answered. Your move.", "info"); drawBoard();
  }, 600);
}

function finish() {
  pz.done = true; pz.solved.add(pz.i);
  say(PUZZLES[pz.i].win, "good");
  $("#pzScore").textContent = `Solved: ${pz.solved.size} of ${PUZZLES.length}` + (pz.solved.size === PUZZLES.length ? ". All done, great work!" : "");
  drawBoard();
}

$("#pzHint").addEventListener("click", () => {
  if (pz.done) return; const P = PUZZLES[pz.i], from = P.moves[pz.step].slice(0, 2);
  say(P.hint, "info"); pz.sel = null; drawBoard({ hint: from });
});
$("#pzReset").addEventListener("click", () => loadPuzzle(pz.i));
$("#pzNext").addEventListener("click", () => loadPuzzle(pz.i + 1));
loadPuzzle(0);

/* ---------- Level finder ---------- */
const LEVELS = [
  { name: "First Moves", text: "Start with the rules, checkmate patterns and simple tactics, learned through games and puzzles. A great fit for kids and new players." },
  { name: "Improver", text: "Build a thinking routine so you stop losing pieces, learn the opening principles, and drill the core tactics: forks, pins and skewers." },
  { name: "Club Player", text: "Work on middlegame plans, calculation and key endgames, using your own games to find the habits holding your rating back." },
  { name: "Tournament", text: "Sharpen a deep repertoire, prepare for opponents, and train calculation and time management for serious events." },
];
$("#quiz").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target), score = ["q1", "q2", "q3", "q4"].reduce((s, k) => s + +f.get(k), 0);
  const L = LEVELS[score <= 2 ? 0 : score <= 5 ? 1 : score <= 8 ? 2 : 3];
  $("#quizResult").innerHTML = `<p class="eyebrow">We suggest</p><h3>${L.name}</h3><p>${L.text}</p><a class="btn btn-gold" href="#book" data-level="${L.name}">Book a free lesson</a>`;
  $("#quizResult [data-level]").addEventListener("click", () => { $("#bookForm select[name=level]").value = L.name; });
});

/* ---------- Pricing buttons fill in the pack ---------- */
$$("[data-plan]").forEach((a) => a.addEventListener("click", () => { $("#planSelect").value = a.dataset.plan; }));

/* ---------- Booking form (opens the visitor's email app) ---------- */
$("#bookForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target), get = (k) => (f.get(k) || "").toString().trim();
  const body = [`Name: ${get("name")}`, `Email: ${get("email")}`, `Level: ${get("level")}`, `Pack: ${get("plan")}`, `Best times: ${get("times") || "-"}`, "", get("notes")].join("\n");
  const subject = `Lesson request: ${get("plan")} (${get("name")})`;
  window.location.href = `mailto:${CONFIG.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  $("#formMsg").textContent = "Your email app should open with the request ready to send.";
});

/* ---------- Reveal on scroll, footer year ---------- */
$("#year").textContent = new Date().getFullYear();
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: .12 });
  $$(".step, .card, .price, .topics > div, .puzzle-info, .quiz fieldset").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
}
