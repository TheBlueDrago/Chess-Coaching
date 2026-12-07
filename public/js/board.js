// Shared chess board for every page: click or tap a piece, then a square. Only legal moves.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;
const uci = (m) => Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const PIECE_NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

function Board(el, opts) {
  let state = null, flip = false, sel = -1, last = [], hint = [], locked = true;
  const squares = [];
  el.classList.add("board");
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
      b.setAttribute("aria-label", Chess.name(i) + (p ? " " + (p === p.toUpperCase() ? "white " : "black ") + PIECE_NAMES[p.toLowerCase()] : ""));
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
    lock(v) { locked = v; if (v) sel = -1; },
    get state() { return state; },
  };
}

function askPromo(color, done) {
  let box = $("#promo");
  if (!box) {
    box = document.createElement("div"); box.id = "promo"; box.className = "promo"; box.hidden = true;
    box.innerHTML = `<div class="promo-box" role="dialog" aria-label="Choose a piece"><p>Promote to</p><div class="promo-btns"></div></div>`;
    document.body.appendChild(box);
  }
  const btns = $(".promo-btns", box);
  btns.innerHTML = "qrbn".split("").map((p) => `<button data-p="${p}" aria-label="${({ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" })[p]}">${pieceHTML(color === "w" ? p.toUpperCase() : p)}</button>`).join("");
  box.hidden = false;
  btns.onclick = (e) => { const b = e.target.closest("[data-p]"); if (!b) return; box.hidden = true; done(b.dataset.p); };
}

// A puzzle player: one try, accepts any move that still forces mate in time (mate puzzles),
// or any move in `answers`. Calls done(solved, info) when finished.
function PuzzlePlayer(boardEl, P, hooks = {}) {
  const s0 = Chess.fromFEN(P.fen), side = s0.turn;
  const board = Board(boardEl, { side: () => side, onMove: (m) => move(m) });
  const z = { s: s0, step: 0, onLine: true, left: P.mate || 0, done: false };
  board.set(s0, { last: [], flip: side === "b" });
  board.lock(false);
  function move(m) {
    const u = uci(m), after = Chess.make(z.s, m), line = P.line || [];
    let ok = false;
    if (z.onLine && u === line[z.step]) ok = true;
    else if (z.step === 0 && P.answers && P.answers.includes(u)) { ok = true; z.onLine = u === line[0]; }
    else if (P.mate) {
      if (z.left === 1) ok = Chess.mates(after, 1);
      else if (z.left === 2) ok = Chess.mates(after, 2);
      if (ok) z.onLine = false;
    }
    board.set(after, { last: [m.from, m.to] });
    if (!ok) return finish(false, m);
    z.s = after; z.step++; z.left--;
    const st = Chess.status(after);
    if (st && st.kind === "checkmate") return finish(true);
    if (!P.mate && (!z.onLine || z.step >= line.length)) return finish(true);
    if (P.mate && z.onLine && z.step >= line.length) return finish(true);
    board.lock(true);
    hooks.progress && hooks.progress("Good move. Keep going.");
    setTimeout(() => {
      if (z.done) return;
      let reply;
      if (z.onLine) reply = Chess.legal(z.s).find((x) => uci(x) === line[z.step]);
      if (!reply) { z.onLine = false; reply = Chess.toughestReply(z.s, Math.max(1, z.left)) || Chess.legal(z.s)[0]; }
      z.s = Chess.make(z.s, reply); z.step++;
      board.set(z.s, { last: [reply.from, reply.to] });
      board.lock(false);
      hooks.progress && hooks.progress("Your opponent answered. Your move.");
    }, hooks.fast ? 10 : 550);
  }
  function finish(solved, wrong) {
    z.done = true; board.lock(true);
    let best = null;
    if (!solved) {
      const m = Chess.legal(s0).find((x) => uci(x) === (P.line || P.answers)[0]);
      best = m ? Chess.san(s0, m) : null;
      setTimeout(() => { if (!z.dead && m) board.set(s0, { last: [], hint: [m.from, m.to] }); }, wrong ? 700 : 0);
    }
    hooks.done && hooks.done(solved, { best, wrong: !!wrong });
  }
  return { skip() { if (!z.done) finish(false); }, kill() { z.dead = true; z.done = true; }, side };
}
