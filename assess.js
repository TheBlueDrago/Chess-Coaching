// Skill assessment: 12 puzzles, then a game against the bot, then a level from Beginner 1 to Advanced 5.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;
const uci = (m) => Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const TEST = /[?&]test\b/.test(location.search);

if (SITE.name !== "Chess Coaching") { $$(".site-name").forEach((el) => (el.textContent = SITE.name)); document.title = document.title.replace("Chess Coaching", SITE.name); }

/* =========================================================
   Board: click a piece, then a square. Only legal moves.
   ========================================================= */
function Board(el, opts) {
  let state = null, flip = false, sel = -1, last = [], hint = [], locked = true;
  const squares = [];
  for (let k = 0; k < 64; k++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "sq";
    b.addEventListener("click", () => click(b._i));
    el.appendChild(b); squares.push(b);
  }
  function draw() {
    const moves = sel >= 0 ? Chess.legal(state).filter((m) => m.from === sel) : [];
    const targets = new Set(moves.map((m) => m.to));
    const checkK = Chess.inCheck(state) ? state.b.indexOf(state.turn === "w" ? "K" : "k") : -1;
    squares.forEach((b, k) => {
      const i = flip ? 63 - k : k, r = i >> 3, c = i & 7, p = state.b[i];
      b._i = i;
      b.className = "sq " + ((r + c) % 2 ? "dark" : "light") + (i === sel ? " sel" : "") + (last.includes(i) ? " last" : "") +
        (hint.includes(i) ? " hint" : "") + (i === checkK ? " check" : "") + (targets.has(i) ? (p ? " cap" : " dot") : "");
      const fileLbl = (flip ? r === 0 : r === 7) ? `<span class="cf">${"abcdefgh"[c]}</span>` : "";
      const rankLbl = (flip ? c === 7 : c === 0) ? `<span class="cr">${8 - r}</span>` : "";
      b.innerHTML = rankLbl + fileLbl + (p ? pieceHTML(p) : "");
      b.setAttribute("aria-label", Chess.name(i) + (p ? " " + (p === p.toUpperCase() ? "white " : "black ") + ({ k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" })[p.toLowerCase()] : ""));
    });
  }
  function click(i) {
    if (locked || !state) return;
    const p = state.b[i], mine = p && (p === p.toUpperCase() ? "w" : "b") === opts.side();
    if (sel >= 0) {
      const cands = Chess.legal(state).filter((m) => m.from === sel && m.to === i);
      if (cands.length) {
        const from = sel; sel = -1;
        if (cands.length > 1) return askPromo(state.turn, (pr) => { const m = cands.find((x) => x.promo.toLowerCase() === pr); draw(); opts.onMove(m, from); });
        draw(); return opts.onMove(cands[0], from);
      }
    }
    sel = mine && sel !== i ? i : -1;
    draw();
  }
  return {
    set(s, o = {}) { state = s; if ("last" in o) last = o.last; if ("flip" in o) flip = o.flip; hint = o.hint || []; sel = -1; draw(); },
    lock(v) { locked = v; if (v) { sel = -1; } },
    get state() { return state; },
  };
}

function askPromo(color, done) {
  const box = $("#promo"), btns = $(".promo-btns", box);
  btns.innerHTML = "qrbn".split("").map((p) => `<button data-p="${p}" aria-label="${({ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" })[p]}">${pieceHTML(color === "w" ? p.toUpperCase() : p)}</button>`).join("");
  box.hidden = false;
  btns.onclick = (e) => { const b = e.target.closest("[data-p]"); if (!b) return; box.hidden = true; done(b.dataset.p); };
}

/* =========================================================
   Puzzles (each checked by the engine; mate puzzles accept any
   move that still forces mate in time)
   ========================================================= */
const PUZZLES = [
  { fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", line: ["a1a8"], mate: 1, r: 400 },
  { fen: "7k/R7/8/8/8/8/8/1R2K3 w - - 0 1", line: ["b1b8"], mate: 1, r: 450 },
  { fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", line: ["h5f7"], mate: 1, r: 550 },
  { fen: "r3k3/8/8/1N6/8/8/8/6K1 w - - 0 1", line: ["b5c7", "e8e7", "c7a8"], task: "White to move and win the rook.", r: 650 },
  { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", line: ["g5f7"], mate: 1, r: 750 },
  { fen: "8/1q6/8/8/4k3/7B/8/7K w - - 0 1", line: ["h3g2", "e4e5", "g2b7"], task: "White to move and win the queen.", r: 900 },
  { fen: "r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1", line: ["d2d8", "a8d8", "d1d8"], mate: 2, r: 1000 },
  { fen: "r6k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1", line: ["c4g8", "a8g8", "h6f7"], mate: 2, r: 1250 },
  { fen: "2kr4/pp1n4/2n5/8/5B2/5Q2/4BPPP/6K1 w - - 0 1", line: ["f3c6", "b7c6", "e2a6"], mate: 2, r: 1450 },
  { fen: "5rk1/5ppp/8/3NR3/8/3Q4/5PPP/6K1 w - - 0 1", line: ["d5e7", "g8h8", "d3h7", "h8h7", "e5h5"], mate: 3, r: 1650 },
  { fen: "5rk1/5p1p/1q4p1/7Q/8/3R4/1B3PPP/6K1 w - - 0 1", line: ["h5h7", "g8h7", "d3h3", "h7g8", "h3h8"], mate: 3, r: 1900 },
  { fen: "4r2k/6pp/8/4N3/2Q5/8/6PP/6K1 w - - 0 1", line: ["e5f7", "h8g8", "f7h6", "g8h8", "c4g8", "e8g8", "h6f7"], mate: 4, r: 2150 },
];
const WORDS = ["one", "two", "three", "four"];
const taskOf = (P) => P.task || `White to move. Checkmate in ${WORDS[P.mate - 1]}.`;

const R = { results: [], times: [], game: null };   // what the player did
let pz = null;
const pzBoard = Board($("#pzBoard"), { side: () => "w", onMove: (m) => puzzleMove(m) });

function show(id) {
  $$(".as-screen").forEach((s) => (s.hidden = s.id !== id));
  const step = { puzzles: "puzzles", choose: "game", game: "game", result: "result" }[id];
  $$("#stepsBar span").forEach((s) => { s.classList.toggle("on", s.dataset.s === step); s.classList.toggle("done", ["puzzles", "game", "result"].indexOf(s.dataset.s) < ["puzzles", "game", "result"].indexOf(step)); });
  window.scrollTo({ top: 0 });
}

function drawDots() {
  $("#pzDots").innerHTML = PUZZLES.map((_, i) => `<i class="${R.results[i] === true ? "ok" : R.results[i] === false ? "no" : i === pz?.i ? "now" : ""}"></i>`).join("");
  $("#pzBar").style.width = (R.results.length / PUZZLES.length) * 100 + "%";
}

function loadPuzzle(i) {
  const P = PUZZLES[i];
  pz = { i, s: Chess.fromFEN(P.fen), step: 0, onLine: true, left: P.mate || 0, t0: Date.now(), done: false };
  $("#pzCount").textContent = `Puzzle ${i + 1} of ${PUZZLES.length}`;
  $("#pzTask").textContent = taskOf(P);
  setMsg("", "");
  $("#pzNext").hidden = true; $("#pzSkip").hidden = false;
  pzBoard.set(pz.s, { last: [], flip: false });
  pzBoard.lock(false);
  drawDots();
}
function setMsg(t, kind) { const m = $("#pzMsg"); m.innerHTML = t; m.className = "pz-msg " + (kind || ""); }

function puzzleMove(m) {
  const P = PUZZLES[pz.i], u = uci(m), after = Chess.make(pz.s, m);
  let ok = false;
  if (pz.onLine && u === P.line[pz.step]) ok = true;
  else if (P.mate) {
    // another move that still forces mate in the moves left (checked only when it is quick)
    const left = pz.left;
    if (left === 1) ok = Chess.mates(after, 1);
    else if (left === 2) ok = Chess.mates(after, 2);
    if (ok) pz.onLine = false;
  }
  pzBoard.set(after, { last: [m.from, m.to] });
  if (!ok) return puzzleEnd(false, m);
  pz.s = after; pz.step++; pz.left--;
  const status = Chess.status(after);
  if (status && status.kind === "checkmate") return puzzleEnd(true);
  if (pz.onLine && pz.step >= P.line.length) return puzzleEnd(true);
  // the defender answers
  pzBoard.lock(true);
  setMsg("Good move. Keep going.", "good");
  setTimeout(() => {
    if (pz.done) return;
    let reply;
    if (pz.onLine) reply = Chess.legal(pz.s).find((x) => uci(x) === P.line[pz.step]);
    if (!reply) { pz.onLine = false; reply = Chess.toughestReply(pz.s, Math.max(1, pz.left)) || Chess.legal(pz.s)[0]; }
    pz.s = Chess.make(pz.s, reply); pz.step++;
    pzBoard.set(pz.s, { last: [reply.from, reply.to] });
    pzBoard.lock(false);
    setMsg("Black answered. Your move.", "info");
  }, TEST ? 10 : 550);
}

function puzzleEnd(solved, wrong) {
  pzBoard.lock(true); pz.done = true;
  const P = PUZZLES[pz.i];
  R.results[pz.i] = solved; R.times[pz.i] = (Date.now() - pz.t0) / 1000;
  if (solved) setMsg(["Solved!", "Correct!", "Nicely done!", "That's it!"][pz.i % 4], "good");
  else {
    // show the right move from the start position
    const s0 = Chess.fromFEN(P.fen), m = Chess.legal(s0).find((x) => uci(x) === P.line[0]);
    setMsg(wrong ? `Not quite. The best move was <b>${Chess.san(s0, m)}</b>.` : `Skipped. The best move was <b>${Chess.san(s0, m)}</b>.`, "bad");
    const at = pz.i; setTimeout(() => { if (pz.i === at) pzBoard.set(s0, { last: [], hint: [m.from, m.to] }); }, wrong ? 700 : 0);
  }
  $("#pzSkip").hidden = true;
  $("#pzNext").hidden = false;
  $("#pzNext").textContent = pz.i === PUZZLES.length - 1 ? "On to the game" : "Next puzzle";
  $("#pzNext").focus({ preventScroll: true });
  drawDots();
}

$("#startBtn").onclick = () => { R.results = []; R.times = []; show("puzzles"); loadPuzzle(0); };
$("#pzSkip").onclick = () => { if (pz && !pz.done) puzzleEnd(false); };
$("#pzNext").onclick = () => {
  if (pz.i < PUZZLES.length - 1) return loadPuzzle(pz.i + 1);
  const n = R.results.filter(Boolean).length;
  $("#pzSummary").textContent = `Puzzles done: you solved ${n} of ${PUZZLES.length}.`;
  show("choose");
};

/* =========================================================
   Game against the bot
   ========================================================= */
let G = null;
const gameBoard = Board($("#gameBoard"), { side: () => G.you, onMove: (m) => playerMove(m) });
const MAX_PLIES = 160;

$$(".color-btn").forEach((b) => (b.onclick = () => {
  let c = b.dataset.color; if (c === "r") c = Math.random() < 0.5 ? "w" : "b";
  startGame(c);
}));

function startGame(you) {
  G = { you, s: Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), hist: [], sans: [], losses: [], over: null, last: [] };
  G.hist.push(Chess.posKey(G.s));
  show("game");
  $("#toResult").hidden = true; $("#resignBtn").hidden = false;
  gameBoard.set(G.s, { flip: you === "b", last: [] });
  drawGame();
  if (you === "w") { gameBoard.lock(false); setStatus("Your move. You are White."); }
  else { gameBoard.lock(true); setTimeout(botTurn, 500); }
}

function setStatus(t) { $("#gameStatus").textContent = t; }

function drawGame() {
  let html = "";
  for (let i = 0; i < G.sans.length; i += 2) html += `<span class="mn">${i / 2 + 1}.</span><span>${G.sans[i]}</span><span>${G.sans[i + 1] || ""}</span>`;
  const ml = $("#moveList"); ml.innerHTML = html; ml.scrollTop = ml.scrollHeight;
  // captured pieces and material difference
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 }, val = { p: 1, n: 3, b: 3, r: 5, q: 9 }, cnt = { w: {}, b: {} };
  for (const p of G.s.b) if (p && !"kK".includes(p)) { const c = p === p.toUpperCase() ? "w" : "b"; cnt[c][p.toLowerCase()] = (cnt[c][p.toLowerCase()] || 0) + 1; }
  const took = (c) => { const o = c === "w" ? "b" : "w"; let out = "", pts = 0;
    for (const t of "qrbnp") { const n = Math.max(0, start[t] - (cnt[o][t] || 0)); pts += n * val[t]; out += pieceHTML(o === "w" ? t.toUpperCase() : t).repeat(n); }
    return { out, pts }; };
  const me = took(G.you), bot = took(G.you === "w" ? "b" : "w"), d = me.pts - bot.pts;
  $("#capsBottom").innerHTML = me.out + (d > 0 ? ` <em>+${d}</em>` : "");
  $("#capsTop").innerHTML = bot.out + (d < 0 ? ` <em>+${-d}</em>` : "");
}

function apply(m) {
  G.sans.push(Chess.san(G.s, m));
  G.s = Chess.make(G.s, m);
  G.hist.push(Chess.posKey(G.s));
  G.last = [m.from, m.to];
  gameBoard.set(G.s, { last: G.last });
  drawGame();
  const st = Chess.status(G.s, G.hist.slice(0, -1));
  if (st) return endGame(st);
  if (G.sans.length >= MAX_PLIES) return endGame({ over: true, kind: "limit" });
  return null;
}

function playerMove(m) {
  if (G.over) return;
  gameBoard.lock(true);
  const before = G.s;
  if (apply(m)) return;
  setStatus("The bot is thinking...");
  setTimeout(() => {
    // how good was the move? compare it with the best move in that position
    try {
      const scored = Chess.scoreMoves(before, 2), best = scored[0].v, mine = scored.find((x) => uci(x.m) === uci(m));
      const cap = (v) => Math.max(-1500, Math.min(1500, v));
      G.losses.push(Math.max(0, Math.min(600, cap(best) - cap(mine ? mine.v : best))));
    } catch (e) {}
    botTurn();
  }, TEST ? 0 : 60);
}

function botTurn() {
  if (G.over) return;
  const t0 = Date.now(), m = Chess.botMove(G.s);
  const wait = TEST ? 0 : Math.max(0, 450 + Math.random() * 500 - (Date.now() - t0));
  setTimeout(() => {
    if (G.over) return;
    if (apply(m)) return;
    gameBoard.lock(false);
    setStatus(Chess.inCheck(G.s) ? "Check! Your move." : "Your move.");
  }, wait);
}

function endGame(st, resigned) {
  G.over = st; gameBoard.lock(true);
  let res, text;
  if (resigned) { res = 0; text = "You resigned."; }
  else if (st.kind === "checkmate") { res = st.winner === G.you ? 1 : 0; text = res ? "Checkmate! You beat the bot." : "Checkmate. The bot wins this one."; }
  else { res = 0.5; text = { stalemate: "Stalemate. It's a draw.", fifty: "Draw by the 50-move rule.", material: "Draw. Not enough pieces left to checkmate.", repetition: "Draw by repetition.", limit: "The game went very long, so it ends as a draw." }[st.kind] || "Draw."; }
  G.res = res;
  setStatus(text);
  $("#resignBtn").hidden = true;
  $("#toResult").hidden = false; $("#toResult").focus({ preventScroll: true });
  return true;
}

$("#resignBtn").onclick = () => { if (G && !G.over && confirm("Resign this game?")) endGame({ over: true, kind: "resign" }, true); };
$("#toResult").onclick = () => showResult();

/* =========================================================
   Scoring: puzzle strength and game play make one score,
   then the score picks one of the 12 levels.
   ========================================================= */
function puzzleScore(results) {
  let best = 1000, bestLL = -Infinity;
  for (let x = 100; x <= 2700; x += 10) {
    let ll = -((x - 1000) ** 2) / (2 * 850 ** 2);
    PUZZLES.forEach((P, i) => { const e = 1 / (1 + 10 ** ((P.r - x) / 400)); ll += Math.log(results[i] ? e : 1 - e); });
    if (ll > bestLL) { bestLL = ll; best = x; }
  }
  return best;
}
function gameScore(res, losses) {
  const n = losses.length, acpl = n ? losses.reduce((a, b) => a + b, 0) / n : 200;
  const byResult = 1000 + (res - 0.5) * 700;
  if (n < 8) return { score: byResult - 150, acpl, n };            // very short game: mostly the result
  let score = 0.55 * (2500 * Math.exp(-acpl / 85)) + 0.45 * byResult;
  if (res === 0) score = Math.min(score, 1250);
  if (res === 1) score = Math.max(score, 1050);
  return { score, acpl, n };
}
const BANDS = [450, 650, 850, 1000, 1150, 1300, 1450, 1600, 1750, 1900, 2050];
const levelIndex = (score) => { let i = 0; while (i < BANDS.length && score >= BANDS[i]) i++; return i; };

const FOCUS = [
  ["Learn how each piece moves and captures", "Practice simple checkmates: queen and king against a king", "Before every move, check: is my piece safe on that square?"],
  ["Spot one-move checkmates and free pieces", "Learn castling, en passant and promotion", "Get your knights and bishops out before moving the queen"],
  ["Basic tactics: forks and attacks on two pieces", "Opening principles: center, development, castle early", "Mate with a rook and king"],
  ["Pins, skewers and discovered attacks", "A simple first opening for White and for Black", "A blunder check before every move"],
  ["Tactics puzzles every day, a few at a time", "What to do after the opening: making a plan", "King and pawn endgames: opposition"],
  ["Two-move combinations and sacrifices", "Pawn structure basics: weak pawns and outposts", "Rook endgames you must know"],
  ["Calculating forcing lines: checks, captures, threats", "Good and bad bishops, strong knights", "Turning an advantage into a win"],
  ["Deeper calculation and candidate moves", "Building a full opening repertoire", "Defending worse positions"],
  ["Positional play: prophylaxis and improving your worst piece", "Complex rook and minor piece endgames", "Reviewing your games without an engine first"],
  ["Long-term planning from the opening into the middlegame", "Exchange sacrifices and dynamic play", "Practical decisions under time pressure"],
  ["Opponent preparation and opening novelties", "Converting small edges in technical endgames", "Mental game: staying sharp for a whole event"],
  ["Elite calculation and visualization training", "Deep opening preparation with your own ideas", "Tournament planning and peak performance"],
];

function showResult() {
  const solved = R.results.filter(Boolean).length;
  const ps = puzzleScore(R.results), gs = gameScore(G.res, G.losses);
  const score = 0.6 * ps + 0.4 * gs.score, idx = levelIndex(score), level = LEVELS[idx];
  const tier = level.split(" ")[0];
  const acc = gs.n >= 4 ? Math.round(Math.max(0, Math.min(100, 100 * Math.exp(-gs.acpl / 150)))) + "%" : "-";
  const gameTxt = G.res === 1 ? "Win" : G.res === 0.5 ? "Draw" : "Loss";
  $("#resLevel").textContent = level;
  $("#resLevel").className = "lvl-" + tier.toLowerCase();
  $("#resTier").textContent = { Beginner: "You are building the foundations. Every level here is a big step.", Intermediate: "You know the game. Now it is about tactics, plans and fewer mistakes.", Advanced: "Strong play. From here, gains come from depth, preparation and precision." }[tier];
  $("#resPuzzles").textContent = `${solved} / ${PUZZLES.length}`;
  $("#resGame").textContent = gameTxt;
  $("#resAcc").textContent = acc;
  $("#resFocus").innerHTML = FOCUS[idx].map((f) => `<li>${f}</li>`).join("");
  $("#resLadder").innerHTML = LEVELS.map((l, i) => `<span class="${l.split(" ")[0].toLowerCase()}${i === idx ? " you" : ""}${i < idx ? " below" : ""}" title="${l}">${l.split(" ")[1]}</span>`).join("");
  try { localStorage.setItem("cc-assessment", JSON.stringify({ level, solved, total: PUZZLES.length, game: gameTxt, date: new Date().toISOString().slice(0, 10) })); } catch (e) {}
  if (TEST) window.__result = { level, ps, gs: gs.score, acpl: gs.acpl, score };
  show("result");
}
$("#retakeBtn").onclick = () => show("intro");

// for automated checks
if (TEST) window.__as = { R, get G() { return G; }, PUZZLES, puzzleScore, gameScore, levelIndex, showResult, loadPuzzle, startGame, endGame };
