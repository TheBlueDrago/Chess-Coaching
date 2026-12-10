// A dialog that replays a game or a line move by move (Start, Back, Forward, End, arrow keys).
// rfReplay({ start: FEN, moves: ["e4", "e5", ...] }, title). Needs engine.js and board.js.
(function () {
  // replay the moves from a class, one at a time
  let replayData = {};
  function openReplay(raw, title, flip) {
    let j = raw; if (typeof raw === "string") { try { j = JSON.parse(raw); } catch (e) { return; } }
    if (!j || !Array.isArray(j.moves)) return;
    j = { start: j.start || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves: j.moves };
    let dlg = document.getElementById("replayDlg");
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.id = "replayDlg"; dlg.className = "stu-dialog replay-dlg"; dlg.setAttribute("aria-labelledby", "replayTitle");
      dlg.innerHTML = '<div class="stu-head"><h2 id="replayTitle"></h2><button class="btn btn-ghost btn-sm" type="button" id="replayClose">Close</button></div><div class="replay-board" id="replayBoard"></div><p class="replay-move" id="replayMove"></p><div class="replay-nav"><button class="btn btn-ghost btn-sm" type="button" id="rpFirst">Start</button><button class="btn btn-ghost btn-sm" type="button" id="rpBack">Back</button><button class="btn btn-gold btn-sm" type="button" id="rpFwd">Forward</button><button class="btn btn-ghost btn-sm" type="button" id="rpLast">End</button></div>';
      document.body.appendChild(dlg);
      dlg.querySelector("#replayClose").onclick = () => dlg.close();
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } if (e.key === "ArrowRight") { e.preventDefault(); go(1); } });
      replayData.board = Board(dlg.querySelector("#replayBoard"), { side: () => "x", onMove: () => {} });
      dlg.querySelector("#rpFirst").onclick = () => go(-999); dlg.querySelector("#rpBack").onclick = () => go(-1);
      dlg.querySelector("#rpFwd").onclick = () => go(1); dlg.querySelector("#rpLast").onclick = () => go(999);
    }
    // every position along the line, from the start
    const states = [Chess.fromFEN(j.start)], lasts = [[]], names = [];
    for (const san of j.moves) { const s = states[states.length - 1], m = Chess.legal(s).find((x) => Chess.san(s, x) === san); if (!m) break; states.push(Chess.make(s, m)); lasts.push([m.from, m.to]); names.push(san); }
    replayData = { ...replayData, states, lasts, names, i: 0, flip: !!flip };
    dlg.querySelector("#replayTitle").textContent = title || "From the board in class";
    go(-999); dlg.showModal(); dlg.querySelector("#rpFwd").focus();
  }
  function go(d) {
    const r = replayData; r.i = Math.max(0, Math.min(r.states.length - 1, r.i + d));
    r.board.set(r.states[r.i], { last: r.lasts[r.i], flip: r.flip }); r.board.lock(true);
    const s0 = r.states[0], n0 = s0.full || 1, k = r.i - 1, ply = (s0.turn === "b" ? 1 : 0) + k;
    document.getElementById("replayMove").textContent = r.i === 0 ? "The starting position. Press Forward or the Right arrow." : `${n0 + Math.floor(ply / 2)}${ply % 2 ? "..." : "."} ${r.names[k]}   (move ${r.i} of ${r.states.length - 1})`;
  }
  window.rfReplay = openReplay;
})();
