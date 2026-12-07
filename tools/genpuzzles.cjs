// Builds puzzles.json: plays bot-vs-bot games and keeps positions with a forced mate in 1, 2 or 3.
const C = require("../public/js/engine.js"), fs = require("fs");
const out = process.argv[2] || "puzzles.json", target = +process.argv[3] || 400;
const seen = new Set(), list = [];
const u = (m) => C.name(m.from) + C.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
let games = 0;
const t0 = Date.now();
while (list.length < target && Date.now() - t0 < 25 * 60 * 1000) {
  let s = C.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"); games++;
  for (let ply = 0; ply < 200; ply++) {
    if (C.status(s)) break;
    const pieces = s.b.filter(Boolean).length;
    if (ply >= 10 && pieces >= 7) {
      const key = s.b.join("") + s.turn;
      if (!seen.has(key)) {
        seen.add(key);
        let n = 0;
        for (const k of [1, 2]) if (C.mateIn(s, k)) { n = k; break; }
        if (!n && pieces <= 22 && C.inCheck(C.make(s, C.legal(s)[0])) !== undefined) {
          // try mate in 3 only when the side to move has checks available (cheap filter)
          const checks = C.legal(s).filter((m) => C.inCheck(C.make(s, m)));
          if (checks.length && checks.length <= 6) { let ok = false; for (const m of checks) if (C.mates(C.make(s, m), 3)) { ok = true; break; } if (ok) n = 3; }
        }
        if (n) {
          // build a full line: key move + toughest replies
          let x = s, line = [], k = n;
          while (k > 0) {
            const m = C.legal(x).find((m) => C.mates(C.make(x, m), k)); line.push(u(m)); x = C.make(x, m);
            if (k === 1) break; const r = C.toughestReply(x, k - 1); line.push(u(r)); x = C.make(x, r); k--;
          }
          list.push({ fen: C.toFEN(s), line, mate: n });
          if (list.length % 25 === 0) { fs.writeFileSync(out, JSON.stringify(list)); console.log(list.length, "puzzles after", games, "games", Math.round((Date.now() - t0) / 1000) + "s"); }
          break; // one puzzle per game keeps the set varied
        }
      }
    }
    // random first moves for variety, then the bot
    const m = ply < 4 ? C.legal(s)[Math.floor(Math.random() * C.legal(s).length)] : C.botMove(s);
    s = C.make(s, m);
  }
}
fs.writeFileSync(out, JSON.stringify(list));
const by = [1, 2, 3].map((k) => list.filter((p) => p.mate === k).length);
console.log("DONE", list.length, "mate1/2/3:", by.join("/"), "games", games);
