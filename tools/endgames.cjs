// Builds the Endgame Essentials puzzles: random lone-king endings, kept only when the engine proves
// "mate in exactly N" with few winning first moves. Seeded, so the output is the same every run.
// Run: node tools/endgames.cjs   (writes src/endgames.json, takes a few seconds)
const fs = require("fs"), path = require("path");
const C = require("../public/js/engine.js");
let seed = 20261207;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const u = (m) => C.name(m.from) + C.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const WORD = { 1: "one", 2: "two", 3: "three" };
const started = Date.now();

function randomFen(white) {
  for (;;) {
    const sq = new Set(), at = {};
    const put = (p) => { let s; do s = rnd(64); while (sq.has(s)); sq.add(s); at[s] = p; return s; };
    const bk = put("k"), wk = put("K");
    if (Math.abs((bk % 8) - (wk % 8)) <= 1 && Math.abs((bk >> 3) - (wk >> 3)) <= 1) continue; // kings touching
    const bf = bk % 8, br = bk >> 3;
    if (!(bf === 0 || bf === 7 || br === 0 || br === 7)) continue; // lone king on the edge, as in the lessons
    white.forEach(put);
    let fen = "";
    for (let r = 0; r < 8; r++) { let e = 0; for (let f = 0; f < 8; f++) { const p = at[r * 8 + f]; if (p) { if (e) fen += e; e = 0; fen += p; } else e++; } if (e) fen += e; if (r < 7) fen += "/"; }
    fen += " w - - 0 1";
    const s = C.fromFEN(fen);
    if (C.inCheck({ ...s, turn: "b" })) continue; // Black may not be in check with White to move
    if (!C.legal({ ...s, turn: "b" }).length) continue; // no stalemated king to start
    return fen;
  }
}

function find(white, n, maxKeys, count, used) {
  const out = [];
  for (let tries = 0; tries < 20000 && out.length < count; tries++) {
    if (Date.now() - started > 25000) throw new Error("too slow, stopped");
    const fen = randomFen(white);
    if (used.has(fen)) continue;
    const s = C.fromFEN(fen);
    if (n > 1 && C.mateIn(s, n - 1)) continue;
    const keys = C.legal(s).filter((m) => C.mates(C.make(s, m), n));
    if (!keys.length || keys.length > maxKeys) continue;
    let x = s, line = [], k = n;
    while (k > 0) { const m = C.legal(x).find((m) => C.mates(C.make(x, m), k)); line.push(u(m)); x = C.make(x, m); if (k === 1) break; const r = C.toughestReply(x, k - 1); line.push(u(r)); x = C.make(x, r); k--; }
    used.add(fen);
    out.push({ fen, task: `White to move. Checkmate in ${WORD[n]}.`, answers: keys.map(u), line });
  }
  if (out.length < count) throw new Error(`only found ${out.length} for ${white.join("")} mate in ${n}`);
  return out;
}

const used = new Set(), plan = [
  ["Queen mate in one", ["Q"], 1, 2, 4],
  ["Queen mate in two", ["Q"], 2, 1, 4],
  ["Rook mate in one", ["R"], 1, 1, 4],
  ["Rook mate in two", ["R"], 2, 1, 4],
  ["Two rooks: the ladder", ["R", "R"], 2, 2, 4],
  ["Queen and rook together", ["Q", "R"], 2, 1, 4],
];
const res = {};
for (const [title, white, n, maxKeys, count] of plan) { res[title] = find(white, n, maxKeys, count, used); console.log(title, res[title].length, "found"); }
// Final test: two of each kind of mate in two, in a mixed order
const mix = [...res["Queen mate in two"].slice(0, 0), ...find(["Q"], 2, 1, 2, used), ...find(["R"], 2, 1, 2, used), ...find(["R", "R"], 2, 1, 2, used)];
res["Final test: mate the lone king"] = [mix[0], mix[2], mix[4], mix[1], mix[3], mix[5]];
fs.writeFileSync(path.join(__dirname, "..", "src", "endgames.json"), JSON.stringify(res));
console.log("written in", Date.now() - started, "ms");
