// Finds "win material" tactics in bot-vs-bot games. Every puzzle is checked by the engine:
// the best move must win at least ~2 points more than any other move, and it must not be a plain
// capture of an undefended piece (those are too easy). node tools/gentactics.cjs out.json 150 [minutes]
const C = require("../public/js/engine.js"), fs = require("fs");
const out = process.argv[2] || "tactics-raw.json", target = +process.argv[3] || 150, mins = +process.argv[4] || 25;
const u = (m) => C.name(m.from) + C.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const list = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : [], seen = new Set(list.map((p) => p.fen.split(" ")[0]));
const t0 = Date.now(); let games = 0;
const defended = (s, sq) => { // is the piece on sq defended by its own side?
  const b = s.b.slice(), piece = b[sq]; if (!piece) return false;
  const own = piece === piece.toUpperCase() ? "w" : "b";
  // ask: if an enemy piece stood there, could the owner capture it?
  const t = { ...s, b: b.slice(), turn: own }; t.b[sq] = own === "w" ? "p" : "P";
  return C.legal(t).some((m) => m.to === sq);
};
while (list.length < target && Date.now() - t0 < mins * 60000) {
  let s = C.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"); games++;
  for (let ply = 0; ply < 140; ply++) {
    if (C.status(s)) break;
    if (ply >= 12 && ply % 2 === 0 || ply >= 12 && Math.random() < 0.5) {
      const key = s.b.join("") + s.turn;
      if (!seen.has(key) && !C.inCheck(s)) {
        seen.add(key);
        const sc = C.scoreMoves(s, 3);
        if (sc.length > 2) {
          const [a, b] = sc, gain = a.v - b.v;
          const capVal = a.m.cap ? VAL[a.m.cap.toLowerCase()] : 0;
          const trivial = a.m.cap && !defended(s, a.m.to);
          if (gain >= 220 && a.v > 150 && a.v < 5000 && !trivial && !(a.m.cap && capVal >= 3 && gain < 400)) {
            const s1 = C.make(s, a.m), r = C.bestMove(s1, 3); let line = [u(a.m)];
            if (r) { const s2 = C.make(s1, r.m), f = C.scoreMoves(s2, 3); if (f.length && (f.length === 1 || f[0].v - f[1].v >= 150)) line.push(u(r.m), u(f[0].m)); }
            const fen = C.toFEN(s);
            seen.add(fen.split(" ")[0]);
            list.push({ fen, line, win: Math.round(a.v / 100), check: C.inCheck(s1), cap: !!a.m.cap });
            fs.writeFileSync(out, JSON.stringify(list));
            if (list.length % 10 === 0) console.log(list.length, "tactics after", games, "games", Math.round((Date.now() - t0) / 1000) + "s");
            break; // one per game for variety
          }
        }
      }
    }
    const m = ply < 4 ? C.legal(s)[Math.floor(Math.random() * C.legal(s).length)] : C.botMove(s, Math.random, 1);
    if (!m) break; s = C.make(s, m);
  }
}
console.log("done", list.length);
