// Verifies drills: mate puzzles mate in exactly N; win puzzles have a clearly best first move. Prints lines.
const C = require("../public/js/engine.js"), D = require("./drills.cjs");
const u = (m) => C.name(m.from) + C.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const N = { one: 1, two: 2, three: 3, four: 4 };
const out = {}; let bad = 0;
for (const [title, list] of Object.entries(D)) {
  out[title] = [];
  for (const d of list) {
    const s = C.fromFEN(d.fen), mm = d.task.match(/Checkmate in (\w+)/), n = mm ? N[mm[1]] : 0;
    if ((d.task.startsWith("White") ? "w" : "b") !== s.turn) { console.log("SIDE", title, d.fen); bad++; continue; }
    if (C.inCheck({ ...s, turn: s.turn === "w" ? "b" : "w" })) { console.log("ILLEGAL (other side in check)", title, d.fen); bad++; continue; }
    if (n) {
      if (n > 1 && C.mateIn(s, n - 1)) { console.log("SHORTER MATE", title, d.fen); bad++; continue; }
      const keys = C.legal(s).filter((m) => C.mates(C.make(s, m), n));
      if (!keys.length) { console.log("NO MATE", title, d.fen); bad++; continue; }
      let x = s, line = [], k = n;
      while (k > 0) { const m = C.legal(x).find((m) => C.mates(C.make(x, m), k)); line.push(u(m)); x = C.make(x, m); if (k === 1) break; const r = C.toughestReply(x, k - 1); line.push(u(r)); x = C.make(x, r); k--; }
      out[title].push({ ...d, answers: keys.map(u), line });
      console.log("ok", title, "mate", n, keys.map(u).join(","), line.join(" "));
    } else {
      const sc = C.scoreMoves(s, 4), gain = sc[0].v - (sc[1] ? sc[1].v : -9999);
      // the winning moves: everything within 60 of the best, when that clearly beats the rest
      const good = sc.filter((x) => x.v >= sc[0].v - 60), rest = sc.find((x) => x.v < sc[0].v - 60);
      const margin = sc[0].v - (rest ? rest.v : -9999);
      if (good.length > 3 || margin < 150) { console.log("NOT CLEAR", title, d.fen, u(sc[0].m), sc[0].v, gain); bad++; continue; }
      const s1 = C.make(s, sc[0].m), r = C.bestMove(s1, 3), line = [u(sc[0].m)];
      if (r) { const s2 = C.make(s1, r.m), f = C.scoreMoves(s2, 3); if (f.length && (f.length === 1 || f[0].v - f[1].v >= 150)) line.push(u(r.m), u(f[0].m)); }
      out[title].push({ ...d, answers: good.map((x) => u(x.m)), line });
      console.log("ok", title, "win", sc[0].v, "margin", margin, good.map((x) => u(x.m)).join(","), "|", line.join(" "));
    }
  }
}
require("fs").writeFileSync(process.argv[2] || "drills-checked.json", JSON.stringify(out));
console.log(bad ? bad + " BAD" : "ALL GOOD");
