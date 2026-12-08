// Skill assessment: 12 puzzles, then a game against the bot, then a level from Beginner 1 to Advanced 5.
const TEST = /[?&]test\b/.test(location.search);

if (SITE.name !== "Chess Coaching") { $$(".site-name").forEach((el) => (el.textContent = SITE.name)); document.title = document.title.replace("Chess Coaching", SITE.name); }

/* =========================================================
   Puzzles (each checked by the engine; mate puzzles accept any
   move that still forces mate in time)
   ========================================================= */
const PUZZLES = [
  { fen: "4kb2/2prppp1/R7/1QNq4/1p1P4/1P2P3/1P3PPP/2B2RK1 w - - 2 32", line: ["a6a8", "d5a8", "b5d7"], mate: 2, r: 850 },
  { fen: "r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1", line: ["d2d8", "a8d8", "d1d8"], mate: 2, r: 1000 },
  { fen: "8/2p4k/6p1/1p6/pN1BQ3/P6K/5P2/8 w - - 0 52", line: ["e4e7", "h7g8", "e7g7"], mate: 2, r: 1100 },
  { fen: "r6k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1", line: ["c4g8", "a8g8", "h6f7"], mate: 2, r: 1250 },
  { fen: "3k4/5p2/5P2/3P4/6P1/PQ6/5K2/8 w - - 1 43", line: ["b3b7", "d8e8", "b7c8"], mate: 2, r: 1350 },
  { fen: "2kr4/pp1n4/2n5/8/5B2/5Q2/4BPPP/6K1 w - - 0 1", line: ["f3c6", "b7c6", "e2a6"], mate: 2, r: 1450 },
  { fen: "8/4R2R/1b1k4/p5P1/2Kp4/2bB4/8/8 w - - 0 45", line: ["d3f5", "b6a7", "e7e6"], mate: 2, r: 1600 },
  { fen: "R7/ppp5/4k3/6Bp/3Qp1bP/8/PP4P1/R5K1 w - - 3 29", line: ["a8d8", "a7a6", "d4f6"], mate: 2, r: 1750 },
  { fen: "k5nr/6bp/p2B1p2/1p1Np1p1/8/3BQ1P1/PPP2P1P/R4RK1 w - b6 0 24", line: ["e3b6", "g8e7", "b6a6"], mate: 2, r: 1900 },
  { fen: "5rk1/5ppp/8/3NR3/8/3Q4/5PPP/6K1 w - - 0 1", line: ["d5e7", "g8h8", "d3h7", "h8h7", "e5h5"], mate: 3, r: 2000 },
  { fen: "Q4bnr/3R2pp/2P3k1/p3p1P1/P1B2B2/5P2/1PN2P1P/4K2R w K e6 0 24", line: ["a8e8", "g6f5", "e8e6", "f5f4", "e6g4"], mate: 3, r: 2150 },
  { fen: "4r2k/6pp/8/4N3/2Q5/8/6PP/6K1 w - - 0 1", line: ["e5f7", "h8g8", "f7h6", "g8h8", "c4g8", "e8g8", "h6f7"], mate: 4, r: 2300 },
];
const WORDS = ["one", "two", "three", "four"];
const taskOf = (P) => P.task || `White to move. Checkmate in ${WORDS[P.mate - 1]}.`;

const R = { results: [], times: [], game: null };   // what the player did
let pz = null;
// Saved on the server as you go, so a refresh never resets the assessment, and it can be taken once a month.
const AS = { done: false, retakeOn: null, month: null };
function asSave(phase, extra = {}) {
  if (TEST || AS.done) return;
  const state = { phase, results: R.results, times: R.times, cur: pz ? pz.i : 0,
    game: G ? { you: G.you, bot: G.bot, moves: G.moves || [], losses: G.losses, res: G.res, over: !!G.over, resigned: !!G.resigned } : null };
  fetch("/api/assessment", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ state, ...extra }) })
    .then((r) => r.json()).then((j) => { if (j && j.error && phase !== "done") { AS.done = true; location.reload(); } }).catch(() => {});
}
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
    // the right move in the position where the mistake happened (not always the first move)
    const here = pz.s;
    let m = pz.onLine ? Chess.legal(here).find((x) => uci(x) === P.line[pz.step]) : null;
    if (!m && P.mate && pz.left > 0) m = Chess.legal(here).find((x) => Chess.mates(Chess.make(here, x), pz.left));
    if (!m) m = Chess.legal(here).find((x) => uci(x) === P.line[0]) || Chess.legal(here)[0];
    // the whole solution from the start
    let s1 = Chess.fromFEN(P.fen), sol = "", n = 1;
    P.line.forEach((u, i) => { const x = Chess.legal(s1).find((y) => uci(y) === u); if (!x) return; if (s1.turn === "w") sol += (i ? " " : "") + n + ". "; else sol += " "; sol += Chess.san(s1, x); if (s1.turn === "b") n++; s1 = Chess.make(s1, x); });
    const there = pz.step > 0 ? "there " : "";
    setMsg((wrong ? "Not quite. " : "Skipped. ") + "The best move " + there + "was <b>" + Chess.san(here, m) + "</b>.<span class=\"sol-line\">Full solution: <b>" + sol + "</b></span>", "bad");
    const at = pz.i; setTimeout(() => { if (pz.i === at) pzBoard.set(here, { last: [], hint: [m.from, m.to] }); }, wrong ? 700 : 0);
  }
  asSave("puzzles");
  $("#pzSkip").hidden = true;
  $("#pzNext").hidden = false;
  $("#pzNext").textContent = pz.i === PUZZLES.length - 1 ? "On to the game" : "Next puzzle";
  $("#pzNext").focus({ preventScroll: true });
  drawDots();
}

$("#startBtn").onclick = () => { if (AS.done) return; R.results = []; R.times = []; show("puzzles"); loadPuzzle(0); asSave("puzzles"); };
$("#pzSkip").onclick = () => { if (pz && !pz.done) puzzleEnd(false); };
$("#pzNext").onclick = () => {
  if (pz.i < PUZZLES.length - 1) return loadPuzzle(pz.i + 1);
  const n = R.results.filter(Boolean).length;
  $("#pzSummary").textContent = `Puzzles done: you solved ${n} of ${PUZZLES.length}.`;
  show("choose"); asSave("choose");
};

/* =========================================================
   Game against the bot
   ========================================================= */
let G = null;
const gameBoard = Board($("#gameBoard"), { side: () => G.you, onMove: (m) => playerMove(m), premove: () => !!(G && !G.over) });
const MAX_PLIES = 160;

// the bot is matched to the puzzle result: 200 (new players) up to 1800 (very strong solvers)
const botFor = (results) => Math.max(200, Math.min(1800, Math.round((200 + ((puzzleScore(results) - 450) * 1600) / 1700) / 50) * 50));
$("#startGameBtn").onclick = () => { if (G && !G.over) return; startGame(Math.random() < 0.5 ? "w" : "b"); };

function startGame(you, resume, bot) {
  G = { you, bot: bot || botFor(R.results), s: Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), hist: [], sans: [], moves: [], losses: [], over: null, last: [] };
  G.hist.push(Chess.posKey(G.s));
  show("game");
  $("#toResult").hidden = true; $("#resignBtn").hidden = false;
  gameBoard.set(G.s, { flip: you === "b", last: [] });
  drawGame();
  if (resume) return;
  asSave("game");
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
  G.moves.push(uci(m));
  G.sans.push(Chess.san(G.s, m));
  G.s = Chess.make(G.s, m);
  G.hist.push(Chess.posKey(G.s));
  G.last = [m.from, m.to];
  gameBoard.set(G.s, { last: G.last });
  drawGame();
  const st = Chess.status(G.s, G.hist.slice(0, -1));
  if (st) return endGame(st);
  if (G.sans.length >= MAX_PLIES) return endGame({ over: true, kind: "limit" });
  asSave("game");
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
  const t0 = Date.now(), m = Chess.ratedMove(G.s, G.bot || 1000);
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
  G.res = res; G.resigned = !!resigned;
  asSave("game");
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
// the game score: mostly how well each move was played (how much it lost against the best move),
// plus the result against a bot of known strength
function gameScore(res, losses, bot = 1000) {
  const n = losses.length, acpl = n ? losses.reduce((a, b) => a + b, 0) / n : 200;
  const byResult = bot + (res - 0.5) * 600;
  if (n < 8) return { score: byResult - 150, acpl, n };            // very short game: mostly the result
  let score = 0.6 * (2500 * Math.exp(-acpl / 85)) + 0.4 * byResult;
  if (res === 0) score = Math.min(score, bot + 350);
  if (res === 1) score = Math.max(score, bot + 50);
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
  const ps = puzzleScore(R.results), gs = gameScore(G.res, G.losses, G.bot || 1000);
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
  $("#resStart").innerHTML = "<b>Where to start:</b> " + { Beginner: 'try lesson 1 of the <a href="courses.html?c=tactics">Tactics Toolkit</a> for free, then <a href="courses.html?c=openings">Openings Made Simple</a> and <a href="courses.html?c=endgames">Endgame Essentials</a>. 30 minute lessons work well at this level.', Intermediate: 'the <a href="courses.html?c=tactics">Tactics Toolkit</a> practice puzzles and its final test, plus rated <a href="puzzles.html">puzzles</a> to keep your eye sharp.', Advanced: 'rated <a href="puzzles.html">puzzles</a> to test your calculation, and 1 hour lessons to go through your own games in depth.' }[tier];
  $("#resLadder").innerHTML = LEVELS.map((l, i) => `<span class="${l.split(" ")[0].toLowerCase()}${i === idx ? " you" : ""}${i < idx ? " below" : ""}" title="${l}">${l.split(" ")[1]}</span>`).join("");
  try { localStorage.setItem("cc-assessment", JSON.stringify({ level, solved, total: PUZZLES.length, game: gameTxt, date: new Date().toISOString().slice(0, 10) })); } catch (e) {}
  if (TEST) window.__result = { level, ps, gs: gs.score, acpl: gs.acpl, score };
  asSave("done", { done: true, level });
  AS.done = true;
  const when = AS.retakeOn ? new Date(AS.retakeOn + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "next month";
  $("#retakeBtn").hidden = true;
  let note = $("#retakeNote"); if (!note) { note = document.createElement("p"); note.id = "retakeNote"; note.className = "retake-note"; $("#retakeBtn").after(note); }
  note.textContent = TEST ? "" : "You can take the assessment once a month. Your next one opens on " + when + ".";
  show("result");
}
$("#retakeBtn").onclick = () => show("intro");

// for automated checks
if (TEST) window.__as = { R, get G() { return G; }, PUZZLES, puzzleScore, gameScore, botFor, levelIndex, showResult, loadPuzzle, startGame, endGame };

/* =========================================================
   Pick up where you left off (saved on the server)
   ========================================================= */
function resumeGame(g) {
  startGame(g.you, true, g.bot);
  for (const u of g.moves || []) {
    const m = Chess.legal(G.s).find((x) => uci(x) === u); if (!m) break;
    G.sans.push(Chess.san(G.s, m)); G.s = Chess.make(G.s, m); G.hist.push(Chess.posKey(G.s)); G.moves.push(u); G.last = [m.from, m.to];
  }
  G.losses = g.losses || [];
  gameBoard.set(G.s, { flip: G.you === "b", last: G.last }); drawGame();
  const st = Chess.status(G.s, G.hist.slice(0, -1));
  if (g.resigned) return endGame({ over: true, kind: "resign" }, true);
  if (st) return endGame(st);
  if (G.s.turn === G.you) { gameBoard.lock(false); setStatus("Welcome back. Your move."); }
  else { gameBoard.lock(true); setStatus("The bot is thinking..."); setTimeout(botTurn, 400); }
}
if (!TEST) fetch("/api/assessment", { credentials: "same-origin" }).then((r) => r.json()).then((j) => {
  if (!j || j.error) return;
  AS.retakeOn = j.retakeOn; AS.month = j.month;
  const st = j.state; if (!st) return;
  R.results = st.results || []; R.times = st.times || [];
  if (j.done || st.phase === "done") {
    G = { you: st.game ? st.game.you : "w", bot: st.game ? st.game.bot : 1000, res: st.game ? st.game.res : 0, losses: st.game ? st.game.losses || [] : [] };
    AS.done = false; showResult(); return; // showResult marks it done again and shows the next date (the server refuses changes)
  }
  if (st.phase === "puzzles") {
    let i = st.cur || 0; if (R.results[i] !== undefined) i++;
    show("puzzles");
    if (i < PUZZLES.length) return loadPuzzle(i);
    pz = { i: PUZZLES.length - 1, done: true };
  }
  if (st.phase === "puzzles" || st.phase === "choose") { $("#pzSummary").textContent = "Puzzles done: you solved " + R.results.filter(Boolean).length + " of " + PUZZLES.length + "."; show("choose"); return; }
  if (st.phase === "game" && st.game) resumeGame(st.game);
}).catch(() => {});
