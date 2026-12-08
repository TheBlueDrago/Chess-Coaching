// Small chess engine: full legal moves (castling, en passant, promotion), check, mate, draws,
// a search for the practice bot, and a mate finder used by the assessment puzzles.
// Board: 64 squares, index 0 = a8, 7 = h8, 56 = a1, 63 = h1. White pieces uppercase.
(function (root) {
  const FILES = "abcdefgh";
  const sq = (n) => (8 - +n[1]) * 8 + FILES.indexOf(n[0]);
  const name = (i) => FILES[i & 7] + (8 - (i >> 3));
  const isW = (p) => p && p === p.toUpperCase();
  const colorOf = (p) => (p ? (isW(p) ? "w" : "b") : null);
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

  function fromFEN(fen) {
    const [pos, turn = "w", cas = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
    const b = [];
    for (const ch of pos.replace(/\//g, "")) /\d/.test(ch) ? b.push(...Array(+ch).fill("")) : b.push(ch);
    return { b, turn, castle: cas === "-" ? "" : cas, ep: ep === "-" ? -1 : sq(ep), half: +half, full: +full };
  }
  function toFEN(s) {
    let out = "";
    for (let r = 0; r < 8; r++) {
      let e = 0;
      for (let c = 0; c < 8; c++) { const p = s.b[r * 8 + c]; if (!p) e++; else { if (e) out += e; e = 0; out += p; } }
      if (e) out += e; if (r < 7) out += "/";
    }
    return `${out} ${s.turn} ${s.castle || "-"} ${s.ep < 0 ? "-" : name(s.ep)} ${s.half} ${s.full}`;
  }
  const posKey = (s) => s.b.join(",") + s.turn + s.castle + s.ep;

  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  // is square i attacked by color c?
  function attacked(b, i, c) {
    const r = i >> 3, f = i & 7, W = c === "w";
    const at = (rr, ff) => (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 ? b[rr * 8 + ff] : null);
    const own = (p, t) => p && colorOf(p) === c && p.toLowerCase() === t;
    const pr = W ? r + 1 : r - 1; // pawn that attacks i sits one rank "behind" from its own view
    if (own(at(pr, f - 1), "p") || own(at(pr, f + 1), "p")) return true;
    for (const [dr, df] of KN) if (own(at(r + dr, f + df), "n")) return true;
    for (const [dr, df] of KG) if (own(at(r + dr, f + df), "k")) return true;
    for (const [dirs, t] of [[DIAG, "b"], [ORTH, "r"]]) for (const [dr, df] of dirs) {
      let rr = r + dr, ff = f + df;
      while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) {
        const p = b[rr * 8 + ff];
        if (p) { if (colorOf(p) === c && (p.toLowerCase() === t || p.toLowerCase() === "q")) return true; break; }
        rr += dr; ff += df;
      }
    }
    return false;
  }
  const kingSq = (b, c) => b.indexOf(c === "w" ? "K" : "k");
  const inCheck = (s, c = s.turn) => { const k = kingSq(s.b, c); return k >= 0 && attacked(s.b, k, c === "w" ? "b" : "w"); };

  function pseudo(s) {
    const { b, turn } = s, out = [], W = turn === "w", them = W ? "b" : "w";
    for (let i = 0; i < 64; i++) {
      const p = b[i]; if (!p || colorOf(p) !== turn) continue;
      const t = p.toLowerCase(), r = i >> 3, f = i & 7;
      const push = (to, extra) => out.push(Object.assign({ from: i, to, piece: p, cap: b[to] || "" }, extra));
      if (t === "p") {
        const dir = W ? -1 : 1, start = W ? 6 : 1, last = W ? 0 : 7, r1 = r + dir;
        const pawnTo = (to, cap, ep) => {
          if ((to >> 3) === last) for (const pr of "qrbn") push(to, { promo: W ? pr.toUpperCase() : pr, cap });
          else push(to, ep ? { ep: true, cap: W ? "p" : "P" } : { cap });
        };
        if (r1 >= 0 && r1 < 8 && !b[r1 * 8 + f]) {
          pawnTo(r1 * 8 + f, "");
          if (r === start && !b[(r + 2 * dir) * 8 + f]) push((r + 2 * dir) * 8 + f, { double: true });
        }
        for (const df of [-1, 1]) {
          const ff = f + df; if (ff < 0 || ff > 7 || r1 < 0 || r1 > 7) continue; const to = r1 * 8 + ff;
          if (b[to] && colorOf(b[to]) === them) pawnTo(to, b[to]);
          else if (to === s.ep) pawnTo(to, "", true);
        }
      } else if (t === "n" || t === "k") {
        for (const [dr, df] of t === "n" ? KN : KG) {
          const rr = r + dr, ff = f + df; if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
          const to = rr * 8 + ff; if (!b[to] || colorOf(b[to]) === them) push(to);
        }
        if (t === "k") {
          const home = W ? 60 : 4, C = s.castle;
          if (i === home && !attacked(b, i, them)) {
            if (C.includes(W ? "K" : "k") && !b[i + 1] && !b[i + 2] && b[i + 3] === (W ? "R" : "r") && !attacked(b, i + 1, them) && !attacked(b, i + 2, them)) push(i + 2, { castle: "k" });
            if (C.includes(W ? "Q" : "q") && !b[i - 1] && !b[i - 2] && !b[i - 3] && b[i - 4] === (W ? "R" : "r") && !attacked(b, i - 1, them) && !attacked(b, i - 2, them)) push(i - 2, { castle: "q" });
          }
        }
      } else {
        const dirs = t === "b" ? DIAG : t === "r" ? ORTH : DIAG.concat(ORTH);
        for (const [dr, df] of dirs) {
          let rr = r + dr, ff = f + df;
          while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) {
            const to = rr * 8 + ff;
            if (!b[to]) push(to); else { if (colorOf(b[to]) === them) push(to); break; }
            rr += dr; ff += df;
          }
        }
      }
    }
    return out;
  }

  function make(s, m) {
    const b = s.b.slice(), W = s.turn === "w";
    b[m.to] = m.promo || m.piece; b[m.from] = "";
    if (m.ep) b[m.to + (W ? 8 : -8)] = "";
    if (m.castle === "k") { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = ""; }
    if (m.castle === "q") { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = ""; }
    let c = s.castle;
    if (c) {
      const strip = (x) => (c = c.replace(x, ""));
      if (m.piece === "K") { strip("K"); strip("Q"); } if (m.piece === "k") { strip("k"); strip("q"); }
      for (const i of [m.from, m.to]) { if (i === 63) strip("K"); if (i === 56) strip("Q"); if (i === 7) strip("k"); if (i === 0) strip("q"); }
    }
    return {
      b, turn: W ? "b" : "w", castle: c, ep: m.double ? (m.from + m.to) / 2 : -1,
      half: m.cap || m.piece.toLowerCase() === "p" ? 0 : s.half + 1, full: s.full + (W ? 0 : 1),
    };
  }

  function legal(s) {
    return pseudo(s).filter((m) => { const n = make(s, m); const k = kingSq(n.b, s.turn); return !attacked(n.b, k, n.turn); });
  }

  function insufficient(b) {
    const left = b.filter((p) => p && p.toLowerCase() !== "k");
    if (!left.length) return true;
    if (left.length === 1 && "nb".includes(left[0].toLowerCase())) return true;
    return false;
  }

  // state of the game: null while it goes on
  function status(s, history = []) {
    const moves = legal(s);
    if (!moves.length) return inCheck(s) ? { over: true, kind: "checkmate", winner: s.turn === "w" ? "b" : "w" } : { over: true, kind: "stalemate" };
    if (s.half >= 100) return { over: true, kind: "fifty" };
    if (insufficient(s.b)) return { over: true, kind: "material" };
    const k = posKey(s); if (history.filter((h) => h === k).length >= 2) return { over: true, kind: "repetition" };
    return null;
  }

  function san(s, m) {
    if (m.castle) return m.castle === "k" ? "O-O" : "O-O-O";
    const t = m.piece.toLowerCase(), all = legal(s);
    let out = "";
    if (t === "p") { if (m.cap) out = FILES[m.from & 7] + "x"; out += name(m.to); if (m.promo) out += "=" + m.promo.toUpperCase(); }
    else {
      out = t.toUpperCase();
      const twins = all.filter((x) => x.to === m.to && x.piece === m.piece && x.from !== m.from);
      if (twins.length) {
        if (!twins.some((x) => (x.from & 7) === (m.from & 7))) out += FILES[m.from & 7];
        else if (!twins.some((x) => (x.from >> 3) === (m.from >> 3))) out += 8 - (m.from >> 3);
        else out += name(m.from);
      }
      if (m.cap) out += "x"; out += name(m.to);
    }
    const n = make(s, m);
    if (inCheck(n)) out += legal(n).length ? "+" : "#";
    return out;
  }

  // ---------- evaluation and search ----------
  const PST = {
    p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
    ke: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
  };
  // score from White's point of view
  function evaluate(s) {
    let sc = 0, mat = 0;
    for (const p of s.b) if (p && !"kK".includes(p)) mat += VAL[p.toLowerCase()];
    const endgame = mat < 2600;
    for (let i = 0; i < 64; i++) {
      const p = s.b[i]; if (!p) continue;
      const t = p.toLowerCase(), W = isW(p), idx = W ? i : (7 - (i >> 3)) * 8 + (i & 7);
      const v = VAL[t] + PST[t === "k" && endgame ? "ke" : t][idx];
      sc += W ? v : -v;
    }
    return sc;
  }
  const MATE = 100000;
  const order = (ms) => ms.sort((a, b) => (b.cap ? VAL[b.cap.toLowerCase()] * 10 - VAL[b.piece.toLowerCase()] : 0) + (b.promo ? 800 : 0) - ((a.cap ? VAL[a.cap.toLowerCase()] * 10 - VAL[a.piece.toLowerCase()] : 0) + (a.promo ? 800 : 0)));

  function quiesce(s, alpha, beta, ctx, qd = 0) {
    ctx.nodes++;
    const stand = (s.turn === "w" ? 1 : -1) * evaluate(s);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qd > 6) return alpha;
    for (const m of order(legal(s).filter((m) => m.cap || m.promo))) {
      const v = -quiesce(make(s, m), -beta, -alpha, ctx, qd + 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  function negamax(s, depth, alpha, beta, ctx, ply) {
    const moves = legal(s);
    if (!moves.length) return inCheck(s) ? -MATE + ply : 0;
    if (s.half >= 100 || insufficient(s.b)) return 0;
    if (depth <= 0) return ctx.noQ ? (s.turn === "w" ? 1 : -1) * evaluate(s) : quiesce(s, alpha, beta, ctx);
    ctx.nodes++;
    for (const m of order(moves)) {
      const v = -negamax(make(s, m), depth - 1, -beta, -alpha, ctx, ply + 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  // every legal move with its score for the side to move
  function scoreMoves(s, depth, opts = {}) {
    const ctx = { nodes: 0, noQ: !!opts.noQ };
    return order(legal(s)).map((m) => ({ m, v: -negamax(make(s, m), depth - 1, -MATE - 1, MATE + 1, ctx, 1) })).sort((a, b) => b.v - a.v);
  }
  function bestMove(s, depth = 3) { const r = scoreMoves(s, depth); return r[0] || null; }

  // bot strength levels (0 weakest .. 4 strongest); level 2 is the assessment bot
  const LEVELS = [
    { shallow: 1, noQ: 0.8, noise: 260, temp: 120, pool: 10 },
    { shallow: 0.6, noQ: 0.5, noise: 160, temp: 80, pool: 8 },
    { shallow: 0.18, noQ: 0.5, noise: 70, temp: 45, pool: 6 },
    { shallow: 0.05, noQ: 0, noise: 30, temp: 20, pool: 4 },
    { shallow: 0, noQ: 0, noise: 8, temp: 6, pool: 3, depth: 3 },
  ];
  // the practice bot: plays decent chess but not perfect chess
  function botMove(s, rnd = Math.random, level = 2) {
    const L = LEVELS[level] || LEVELS[2];
    const shallow = rnd() < L.shallow;            // now and then it only looks one move ahead
    const scored = scoreMoves(s, shallow ? 1 : L.depth || 2, { noQ: shallow && rnd() < L.noQ });
    if (!scored.length) return null;
    const best = scored[0].v;
    if (best > MATE / 2) return scored[0].m;       // always takes a mate it sees
    const pool = scored.slice(0, L.pool).map((x) => ({ m: x.m, w: Math.exp(-Math.max(0, best - x.v + (rnd() - 0.5) * L.noise) / L.temp) }));
    let t = pool.reduce((a, x) => a + x.w, 0) * rnd();
    for (const x of pool) { t -= x.w; if (t <= 0) return x.m; }
    return pool[0].m;
  }

  // a bot of a given rating (200 to 1800): weaker bots look less deep, choose among more moves and add
  // more noise; the weakest also play a random move now and then
  function ratedMove(s, rating, rnd = Math.random) {
    const t = Math.max(0, Math.min(1, (rating - 200) / 1600));
    const moves = legal(s); if (!moves.length) return null;
    if (rnd() < Math.max(0, 0.4 * (1 - t / 0.35))) return moves[Math.floor(rnd() * moves.length)];
    const L = { shallow: Math.max(0, 1 - 1.25 * t), noQ: Math.max(0, 0.9 - 1.1 * t), noise: 10 + 520 * (1 - t) ** 2, temp: 8 + 320 * (1 - t) ** 2, pool: Math.round(24 - 21 * t), depth: 2 };
    const shallow = rnd() < L.shallow;
    const scored = scoreMoves(s, shallow ? 1 : L.depth, { noQ: shallow && rnd() < L.noQ });
    const best = scored[0].v;
    if (best > MATE / 2 && rnd() < 0.5 + t / 2) return scored[0].m; // stronger bots never miss a mate they see
    const pool = scored.slice(0, L.pool).map((x) => ({ m: x.m, w: Math.exp(-Math.max(0, best - x.v + (rnd() - 0.5) * L.noise) / L.temp) }));
    let w = pool.reduce((a, x) => a + x.w, 0) * rnd();
    for (const x of pool) { w -= x.w; if (w <= 0) return x.m; }
    return pool[0].m;
  }

  // ---------- mate finder for puzzles ----------
  // can the side to move force mate within n of its own moves?
  function mateIn(s, n) {
    if (n < 1) return false;
    for (const m of legal(s)) if (mates(make(s, m), n)) return true;
    return false;
  }
  // after the attacker's move: is the defender mated now, or will be within n-1 more attacker moves?
  function mates(after, n) {
    const replies = legal(after);
    if (!replies.length) return inCheck(after);
    if (n <= 1) return false;
    return replies.every((r) => mateIn(make(after, r), n - 1));
  }
  // the reply that holds out longest
  function toughestReply(after, n) {
    const replies = legal(after);
    let best = null, bestLen = -1;
    for (const r of replies) {
      const nx = make(after, r); let len = 1;
      while (len < n && !mateIn(nx, len)) len++;
      if (len > bestLen) { bestLen = len; best = r; }
    }
    return best;
  }

  const api = { fromFEN, toFEN, legal, make, status, inCheck, san, evaluate, scoreMoves, bestMove, botMove, ratedMove, mateIn, mates, toughestReply, posKey, sq, name, isW, MATE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Chess = api;
})(typeof window !== "undefined" ? window : globalThis);
