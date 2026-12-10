// Five bots of rising strength: free accounts play Pawn and Knight, members play all five.
(async function () {
  const me = await meReady, gate = byId("gate");
  const lockScreen = (title, text, btns) => (gate.innerHTML = `<div class="panel lockbox"><h2>${title}</h2><p>${text}</p>${btns}</div>`);
  if (!me.user) return lockScreen("Log in to play the bots", "A free account plays the Pawn and Knight bots. Starter and Master members play all five.", `<a class="btn btn-gold" href="login.html?next=play.html">Log in</a><a class="btn btn-ghost" href="signup.html?next=play.html">Sign up</a>`);
  let allowed = me.user.plan === "none" ? 2 : 5;
  try { allowed = (await api("/api/bots")).allowed || allowed; } catch (e) {}

  const BOTS = [
    { name: "Pawn", piece: "P", note: "Just learning" },
    { name: "Knight", piece: "N", note: "Friendly" },
    { name: "Bishop", piece: "B", note: "Solid" },
    { name: "Rook", piece: "R", note: "Tough" },
    { name: "Queen", piece: "Q", note: "Toughest" },
  ];
  const askBot = new URLSearchParams(location.search).get("bot");
  let bot = askBot !== null && +askBot >= 0 && +askBot <= 4 ? +askBot : +(localStorage.getItem("rf-bot") || 1);
  if (!(bot < allowed)) bot = allowed - 1;
  let color = "w", G = null;
  byId("pickBot").hidden = false;
  byId("bots").innerHTML = BOTS.map((b, i) => i < allowed
    ? `<button class="bot${i === bot ? " on" : ""}" data-i="${i}">${pieceHTML(b.piece)}${b.name} bot<small>${b.note}</small><span class="bot-bars" aria-label="Strength ${i + 1} of 5">${[0, 1, 2, 3, 4].map((k) => `<i${k <= i ? " class=\"on\"" : ""}></i>`).join("")}</span></button>`
    : `<a class="bot locked" href="account.html?join=starter" title="Members only">${pieceHTML(b.piece)}${b.name} bot<small>Members only</small><span class="bot-bars" aria-label="Strength ${i + 1} of 5">${[0, 1, 2, 3, 4].map((k) => `<i${k <= i ? " class=\"on\"" : ""}></i>`).join("")}</span></a>`).join("");
  if (allowed < 5) byId("bots").insertAdjacentHTML("afterend", `<p class="bot-free-note">Free account: you can play the Pawn and Knight bots. <a href="account.html?join=starter">Join Starter or Master</a> to play the Bishop, Rook and Queen bots.</p>`);
  byId("bots").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { bot = +b.dataset.i; localStorage.setItem("rf-bot", bot); byId("bots").querySelectorAll(".bot").forEach((x) => x.classList.toggle("on", x === b)); }));
  byId("colorSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => { color = b.dataset.c; byId("colorSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); }));

  const board = Board(byId("gameBoard"), { side: () => G.you, onMove: (m) => playerMove(m), premove: () => !!(G && !G.over) });
  byId("playBtn").onclick = () => start(color === "r" ? (Math.random() < 0.5 ? "w" : "b") : color);
  byId("newBtn").onclick = () => { byId("gameView").hidden = true; byId("pickBot").hidden = false; };

  function start(you) {
    G = { you, s: Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), hist: [], sans: [], states: [], over: false, gid: Math.random() };
    G.hist.push(Chess.posKey(G.s));
    byId("pickBot").hidden = true; byId("gameView").hidden = false;
    byId("botName").textContent = BOTS[bot].name + " bot";
    board.set(G.s, { flip: you === "b", last: [] }); draw();
    byId("resignBtn").hidden = false;
    if (you === "w") { board.lock(false); status("Your move. You are White."); } else { board.lock(true); botTurn(); }
  }
  const status = (t) => (byId("gameStatus").textContent = t);
  function draw() {
    let html = "";
    for (let i = 0; i < G.sans.length; i += 2) html += `<span class="mn">${i / 2 + 1}.</span><span>${G.sans[i]}</span><span>${G.sans[i + 1] || ""}</span>`;
    const ml = byId("moveList"); ml.innerHTML = html; ml.scrollTop = ml.scrollHeight;
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 }, val = { p: 1, n: 3, b: 3, r: 5, q: 9 }, cnt = { w: {}, b: {} };
    for (const p of G.s.b) if (p && !"kK".includes(p)) { const c = p === p.toUpperCase() ? "w" : "b"; cnt[c][p.toLowerCase()] = (cnt[c][p.toLowerCase()] || 0) + 1; }
    const took = (c) => { const o = c === "w" ? "b" : "w"; let out = "", pts = 0; for (const t of "qrbnp") { const n = Math.max(0, start[t] - (cnt[o][t] || 0)); pts += n * val[t]; out += pieceHTML(o === "w" ? t.toUpperCase() : t).repeat(n); } return { out, pts }; };
    const me2 = took(G.you), bt = took(G.you === "w" ? "b" : "w"), d = me2.pts - bt.pts;
    byId("capsBottom").innerHTML = me2.out + (d > 0 ? ` <em>+${d}</em>` : "");
    byId("capsTop").innerHTML = bt.out + (d < 0 ? ` <em>+${-d}</em>` : "");
    byId("undoBtn").disabled = G.over || G.states.length < 2 && !(G.states.length === 1 && G.s.turn === G.you);
  }
  function apply(m) {
    G.states.push({ s: G.s, sans: G.sans.slice(), hist: G.hist.slice() });
    G.sans.push(Chess.san(G.s, m)); G.s = Chess.make(G.s, m); G.hist.push(Chess.posKey(G.s));
    board.set(G.s, { last: [m.from, m.to] }); draw();
    const st = Chess.status(G.s, G.hist.slice(0, -1));
    if (st) { end(st); return true; }
    return false;
  }
  // your recent games, with Replay
  async function myGames() {
    let j; try { j = await api("/api/bots/games"); } catch (e) { return; }
    const list = (j && j.games) || []; byId("myGames").hidden = !list.length; if (!list.length) return;
    const when = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const said = { won: "You won", lost: "You lost", draw: "Draw", resigned: "You resigned" };
    byId("myGamesList").innerHTML = list.map((g, i) => `<li><span><b>${esc(g.bot)} bot</b> <small>${g.color === "w" ? "you had White" : "you had Black"}, ${when(g.ended_at)}, ${g.moves.split(" ").length} moves</small></span><span class="mg-res ${esc(g.result)}">${said[g.result] || ""}</span><button class="btn btn-ghost btn-sm" type="button" data-mg="${i}">Replay</button></li>`).join("");
    byId("myGamesList").querySelectorAll("[data-mg]").forEach((b) => (b.onclick = () => { const g = list[+b.dataset.mg]; window.rfReplay({ moves: g.moves.split(" ") }, `You vs the ${g.bot} bot`, g.color === "b"); }));
  }
  myGames();
  function end(st, resigned) {
    G.over = true; board.lock(true);
    // keep the game with the account, so the coach can go over it in a lesson
    if (G.sans.length >= 4) {
      const result = resigned ? "resigned" : st && st.kind === "checkmate" ? (st.winner === G.you ? "won" : "lost") : "draw";
      fetch("/api/bots/game", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ bot: BOTS[bot].name, color: G.you, result, moves: G.sans.join(" ") }) }).then(myGames, () => {});
    }
    // the dashboard ladder and goals: a game played today, and which bots you have beaten
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    try { localStorage.setItem("rf-botday", JSON.stringify(day)); if (!resigned && st && st.kind === "checkmate" && st.winner === G.you) { const b = JSON.parse(localStorage.getItem("rf-beaten") || "[]"); if (!b.includes(bot)) { b.push(bot); localStorage.setItem("rf-beaten", JSON.stringify(b)); } } } catch (e) {}
    if (resigned) status("You resigned. Try again?");
    else if (st.kind === "checkmate") status(st.winner === G.you ? `Checkmate! You beat the ${BOTS[bot].name} bot.` : `Checkmate. The ${BOTS[bot].name} bot wins this time.`);
    else status({ stalemate: "Stalemate. It's a draw.", fifty: "Draw by the 50-move rule.", material: "Draw. Not enough pieces to checkmate.", repetition: "Draw by repetition." }[st.kind] || "Draw.");
    byId("resignBtn").hidden = true; draw();
  }
  function playerMove(m) { if (G.over) return; board.lock(true); if (apply(m)) return; botTurn(); }
  function botTurn() {
    const gid = G.gid, my = G.states.length;
    status(`The ${BOTS[bot].name} bot is thinking...`);
    setTimeout(() => {
      if (G.gid !== gid || G.over || G.states.length !== my) return;
      const t0 = Date.now(), m = Chess.botMove(G.s, Math.random, bot);
      setTimeout(() => {
        if (G.gid !== gid || G.over || G.states.length !== my) return;
        if (apply(m)) return;
        board.lock(false); status(Chess.inCheck(G.s) ? "Check! Your move." : "Your move.");
      }, Math.max(0, 350 + Math.random() * 400 - (Date.now() - t0)));
    }, 60);
  }
  byId("undoBtn").onclick = () => {
    if (G.over) return;
    // take back to the last position where it was your move
    let back = G.states.length;
    while (back > 0) { back--; if (G.states[back].s.turn === G.you) break; }
    const x = G.states[back]; if (!x || x.s.turn !== G.you) return;
    G.states = G.states.slice(0, back); G.s = x.s; G.sans = x.sans; G.hist = x.hist; G.gid = Math.random();
    board.set(G.s, { last: [] }); board.lock(false); status("Move taken back. Your move."); draw();
  };
  byId("resignBtn").onclick = () => { if (!G.over && confirm("Resign this game?")) end({}, true); };
})();
