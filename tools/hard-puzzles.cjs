// Ranks the members' mate puzzles by how hard they are, turned so White moves: node tools/hard-puzzles.cjs > out.json
const C = require("../public/js/engine.js"), P = require("../src/puzzles.json");
const flipSq = (s) => s[0] + (9 - +s[1]) + s.slice(2);
function whiteToMove(p) {
  const [b, t, c, ep, h, f] = p.fen.split(" ");
  if (t === "w") return p;
  const sw = (x) => x.replace(/[a-z]/gi, (ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()));
  const board = sw(b.split("/").reverse().join("/")), cas = c === "-" ? "-" : sw(c).split("").sort().join("");
  return { fen: [board, "w", cas, ep === "-" ? "-" : flipSq(ep), h, f].join(" "), line: p.line.map(flipSq), mate: p.mate };
}
const uci = (m) => C.name(m.from) + C.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const out = [];
for (const raw of P) {
  if (raw.mate < 2) continue;
  const p = whiteToMove(raw), s = C.fromFEN(p.fen), t0 = Date.now();
  if (C.mateIn(s, p.mate - 1)) continue;               // a shorter mate exists: skip
  const keys = C.legal(s).filter((m) => C.mates(C.make(s, m), p.mate));
  if (keys.length !== 1 || uci(keys[0]) !== p.line[0]) continue; // only one winning first move
  const k = keys[0], after = C.make(s, k);
  const check = C.inCheck(after), capture = !!s.b[k.to];
  const replies = C.legal(after).length, pieces = p.fen.split(" ")[0].replace(/[^a-z]/gi, "").length;
  const sacrifice = capture ? 0 : 1;
  const score = p.mate * 3 + (check ? 0 : 4) + (capture ? 0 : 1) + Math.min(replies, 20) / 10 + pieces / 16;
  out.push({ ...p, check, capture, replies, score: +score.toFixed(2), ms: Date.now() - t0 });
}
out.sort((a, b) => b.score - a.score);
console.log(JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n{"));
