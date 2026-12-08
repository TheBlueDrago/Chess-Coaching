// Homework: puzzles the coach assigned. Every answer is saved on the server right away.
(async function () {
  const id = +new URLSearchParams(location.search).get("a");
  let H;
  try { H = await api("/api/assignment/" + id); } catch (e) { byId("hwTitle").textContent = e.message; byId("hwNote").textContent = "Open your homework from your dashboard."; document.querySelectorAll("#trainer .task, #hwSkip, #hwBoard, #trainer .board-col").forEach((x) => (x.hidden = true)); byId("trainer").classList.add("hw-missing"); return; }
  byId("hwTitle").textContent = H.title; byId("hwNote").textContent = H.note || "";
  let at = 0, player = null, prog = H.progress || {};
  const next = () => { while (at < H.items.length && at in prog) at++; };
  const score = () => Object.values(prog).filter(Boolean).length;
  function finish() {
    if (player) player.kill(); byId("hwBoard").innerHTML = "";
    byId("hwCount").textContent = "Finished"; byId("hwTask").textContent = "All done.";
    byId("hwMsg").innerHTML = `Your score: <b>${score()} of ${H.items.length}</b>. The coach can see it.`; byId("hwMsg").className = "pz-msg good";
    byId("hwSkip").hidden = byId("hwNext").hidden = true;
  }
  function start() {
    next(); if (at >= H.items.length) return finish();
    const P = H.items[at];
    byId("hwCount").textContent = `Puzzle ${at + 1} of ${H.items.length}, score ${score()}`;
    byId("hwTask").textContent = P.task; byId("hwMsg").textContent = ""; byId("hwMsg").className = "pz-msg"; byId("hwNext").hidden = true; byId("hwSkip").hidden = false;
    if (player) player.kill(); byId("hwBoard").innerHTML = "";
    const mine = at;
    player = PuzzlePlayer(byId("hwBoard"), P, {
      progress: (t) => { byId("hwMsg").textContent = t; byId("hwMsg").className = "pz-msg info"; },
      done: (ok, info) => {
        prog[mine] = ok; api("/api/assignment/" + id, { i: mine, ok }).then((r) => { if (r.progress) prog = r.progress; }).catch(() => {});
        byId("hwMsg").innerHTML = ok ? "Correct!" : `Not quite. The best move ${info.later ? "there " : ""}was <b>${esc(info.best || "")}</b>.${info.solution ? `<span class="sol-line">Full solution: <b>${esc(info.solution)}</b></span>` : ""}`;
        byId("hwMsg").className = "pz-msg " + (ok ? "good" : "bad"); byId("hwSkip").hidden = true;
        byId("hwNext").hidden = false; byId("hwNext").textContent = Object.keys(prog).length >= H.items.length ? "See my score" : "Next puzzle";
        byId("hwCount").textContent = `Puzzle ${mine + 1} of ${H.items.length}, score ${score()}`;
      },
    });
  }
  byId("hwSkip").onclick = () => player && player.skip();
  byId("hwNext").onclick = start;
  start();
})();
