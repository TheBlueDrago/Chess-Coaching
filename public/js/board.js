// Shared chess board for every page: click or tap a piece, then a square, or drag the piece. Only legal moves.
// Pages that play a game can turn on pre-moves (opts.premove: () => true while the game is on): while the
// other side is thinking, the player can queue one move, and it is played as soon as it is their turn.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const pieceHTML = (p) => `<span class="pc ${p === p.toUpperCase() ? "w" : "b"}">${GLYPH[p.toLowerCase()]}︎</span>`;
const uci = (m) => Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
const PIECE_NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

function Board(el, opts) {
  let state = null, flip = false, sel = -1, last = [], hint = [], locked = true, pre = null, preSel = -1, drag = null, skipClick = { until: 0, sq: [] };
  const squares = [];
  el.classList.add("board");
  for (let k = 0; k < 64; k++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "sq";
    b.addEventListener("click", () => { if (Date.now() < skipClick.until && skipClick.sq.includes(b._i)) return; click(b._i); });
    el.appendChild(b); squares.push(b);
  }
  function draw() {
    const moves = sel >= 0 ? Chess.legal(state).filter((m) => m.from === sel) : preSel >= 0 ? preMoves().filter((m) => m.from === preSel) : [];
    const targets = new Set(moves.map((m) => m.to)), side = opts.side();
    const checkK = Chess.inCheck(state) ? state.b.indexOf(state.turn === "w" ? "K" : "k") : -1;
    squares.forEach((b, k) => {
      const i = flip ? 63 - k : k, r = i >> 3, c = i & 7, p = state.b[i];
      b._i = i;
      b.className = "sq " + ((r + c) % 2 ? "dark" : "light") + (i === sel ? " sel" : "") + (last.includes(i) ? " last" : "") +
        (hint.includes(i) ? " hint" : "") + (i === checkK ? " check" : "") + (targets.has(i) ? (p ? " cap" : " dot") : "") +
        (i === preSel ? " sel" : "") + (pre && (pre.from === i || pre.to === i) ? " pre" : "") + (p && (p === p.toUpperCase() ? "w" : "b") === side ? " mine" : "");
      const fileLbl = (flip ? r === 0 : r === 7) ? `<span class="cf">${"abcdefgh"[c]}</span>` : "";
      const rankLbl = (flip ? c === 7 : c === 0) ? `<span class="cr">${8 - r}</span>` : "";
      b.innerHTML = rankLbl + fileLbl + (p ? pieceHTML(p) : "");
      b.setAttribute("aria-label", Chess.name(i) + (p ? " " + (p === p.toUpperCase() ? "white " : "black ") + PIECE_NAMES[p.toLowerCase()] : ""));
    });
  }
  // moves the player could make next turn (for pre-moves): same position, their turn
  function preMoves() { try { return Chess.legal({ ...state, turn: opts.side(), ep: -1 }); } catch (e) { return []; } }
  const canPre = () => !!(opts.premove && opts.premove() && state && state.turn !== opts.side());
  function prePick(i) {
    const p = state.b[i], mine = p && (p === p.toUpperCase() ? "w" : "b") === opts.side();
    if (preSel >= 0 && preMoves().some((m) => m.from === preSel && m.to === i)) { pre = { from: preSel, to: i }; preSel = -1; draw(); return; }
    if (mine && preSel !== i) { preSel = i; pre = null; } else { preSel = -1; pre = null; }
    draw();
  }
  function tryPre() {
    if (!pre || locked || !state || state.turn !== opts.side()) return;
    const want = pre; pre = null; preSel = -1;
    const cands = Chess.legal(state).filter((m) => m.from === want.from && m.to === want.to);
    if (!cands.length) { draw(); return; } // no longer legal: dropped
    const m = cands.find((x) => !x.promo || x.promo.toLowerCase() === "q") || cands[0];
    sel = -1; draw(); opts.onMove(m, want.from);
  }
  function click(i) {
    if (!state) return;
    if (locked) { if (canPre()) prePick(i); return; }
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
  const sqAt = (x, y) => { const t = document.elementFromPoint(x, y), b = t && t.closest(".sq"); return b && el.contains(b) ? b._i : -1; };
  el.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || !state) return;
    const b = e.target.closest(".sq"); if (!b || !el.contains(b)) return;
    const i = b._i, p = state.b[i], mine = p && (p === p.toUpperCase() ? "w" : "b") === opts.side();
    if (!mine || (locked && !canPre())) return;
    const g = b.querySelector(".pc"); if (!g) return;
    e.preventDefault();
    const r = b.getBoundingClientRect();
    drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, ghost: null, size: r.width, src: g };
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      if (locked) { if (preSel !== drag.i) { preSel = drag.i; pre = null; draw(); } } else if (sel !== drag.i) { sel = drag.i; draw(); }
      const gh = document.createElement("div"); gh.className = "drag-ghost"; gh.style.width = gh.style.height = drag.size * 1.15 + "px"; gh.style.fontSize = getComputedStyle(el.querySelector(".sq")).fontSize;
      gh.innerHTML = pieceHTML(state.b[drag.i]); document.body.appendChild(gh); drag.ghost = gh;
      const from = squares.find((x) => x._i === drag.i); if (from) from.classList.add("dragging");
    }
    drag.ghost.style.transform = `translate(${e.clientX - drag.size * 0.575}px, ${e.clientY - drag.size * 0.7}px)`;
    squares.forEach((x) => x.classList.remove("over")); const o = sqAt(e.clientX, e.clientY); if (o >= 0) { const t = squares.find((x) => x._i === o); if (t) t.classList.add("over"); }
  });
  const endDrag = (e, cancel) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    squares.forEach((x) => x.classList.remove("over", "dragging"));
    if (!d.moved) { // a tap on a piece (pointer capture keeps the click off the square, so handle it here)
      if (!cancel) { skipClick = { until: Date.now() + 350, sq: [d.i] }; click(d.i); }
      return;
    }
    const to = cancel ? -1 : sqAt(e.clientX, e.clientY);
    skipClick = { until: Date.now() + 350, sq: [d.i, to] };
    if (to < 0 || to === d.i) { draw(); return; }
    if (locked) { if (canPre()) { preSel = d.i; prePick(to); } return; }
    sel = d.i; click(to);
  };
  el.addEventListener("pointerup", (e) => endDrag(e, false));
  el.addEventListener("pointercancel", (e) => endDrag(e, true));
  el.addEventListener("contextmenu", (e) => { if (pre || preSel >= 0) { e.preventDefault(); pre = null; preSel = -1; draw(); } });
  return {
    set(s, o = {}) { state = s; if ("last" in o) last = o.last; if ("flip" in o) flip = o.flip; hint = o.hint || []; sel = -1; if (opts.premove && !opts.premove()) { pre = null; preSel = -1; } draw(); if (pre) setTimeout(tryPre, 60); },
    lock(v) { locked = v; if (v) sel = -1; if (!v && pre) setTimeout(tryPre, 60); },
    clearPremove() { pre = null; preSel = -1; if (state) draw(); },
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
      // the right move in the position where the mistake happened (not always the first move)
      const here = z.s, line = P.line || [];
      let m = null;
      if (z.onLine && line[z.step]) m = Chess.legal(here).find((x) => uci(x) === line[z.step]);
      if (!m && z.step === 0 && P.answers) m = Chess.legal(here).find((x) => uci(x) === P.answers[0]);
      if (!m && P.mate && z.left > 0) m = Chess.legal(here).find((x) => Chess.mates(Chess.make(here, x), z.left));
      if (!m) { const sc = Chess.scoreMoves(here, 2); m = sc.length ? sc[0].m : null; }
      best = m ? Chess.san(here, m) : null;
      setTimeout(() => { if (!z.dead && m) board.set(here, { last: [], hint: [m.from, m.to] }); }, wrong ? 700 : 0);
    }
    hooks.done && hooks.done(solved, { best, wrong: !!wrong, solution: solutionText(), later: z.step > 0 });
  }
  // the whole solution: "1. Qa1+ Kb4 2. Qb2#" (Black to move starts "1... ")
  function solutionMoves() {
    const out = []; let s = s0;
    for (const u of P.line || []) { const m = Chess.legal(s).find((x) => uci(x) === u); if (!m) break; out.push({ s, m, san: Chess.san(s, m) }); s = Chess.make(s, m); }
    return out;
  }
  function solutionText() {
    const mv = solutionMoves(); if (!mv.length) return "";
    let n = 1, txt = side === "b" ? "1... " : "";
    mv.forEach((x, i) => { if (x.s.turn === "w") txt += (i ? " " : "") + n + ". "; else if (i) txt += " "; txt += x.san; if (x.s.turn === "b") n++; });
    return txt;
  }
  function playSolution(onEnd) {
    const mv = solutionMoves(); let i = 0;
    z.playing = (z.playing || 0) + 1; const me = z.playing;
    board.set(s0, { last: [] });
    const tick = () => {
      if (z.dead || z.playing !== me) return;
      if (i >= mv.length) return onEnd && onEnd();
      const x = mv[i++]; board.set(Chess.make(x.s, x.m), { last: [x.m.from, x.m.to] });
      setTimeout(tick, 900);
    };
    setTimeout(tick, 500);
  }
  return { skip() { if (!z.done) finish(false); }, kill() { z.dead = true; z.done = true; }, playSolution, side };
}
