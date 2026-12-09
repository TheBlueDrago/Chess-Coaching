// Members vs members: a lobby of open games, private invite links, and live games with clocks.
// The server checks every move; this page only shows the game and sends what the player does.
(async function () {
  const me = await meReady, gate = byId("gate");
  const lockScreen = (title, text, btns) => (gate.innerHTML = `<div class="panel lockbox"><h2>${title}</h2><p>${text}</p>${btns}</div>`);
  const back = encodeURIComponent(location.pathname.slice(1) + location.search);
  if (!me.user) return lockScreen("Log in to play other members", "Starter and Master members play live games against each other, with clocks and a game rating.", `<a class="btn btn-gold" href="login.html?next=${back}">Log in</a><a class="btn btn-ghost" href="play.html">Play the bots</a>`);
  let info;
  try { info = await api("/api/versus/me"); }
  catch (e) { return lockScreen("Members play members", "Live games against other students are part of the Starter and Master memberships. With a free account you can play the Pawn and Knight bots.", `<a class="btn btn-gold" href="account.html?join=starter">See memberships</a><a class="btn btn-ghost" href="play.html">Play the bots</a>`); }

  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const gameId = new URLSearchParams(location.search).get("g"), watch = new URLSearchParams(location.search).get("watch") === "1";
  const TC_NAMES = { "3+2": "Blitz", "5+0": "Blitz", "10+0": "Rapid", "15+10": "Rapid", "30+0": "Classical" };
  const tcText = (tc) => { const [m, s] = tc.split("+"); return `${m} min${+s ? ` + ${s}s` : ""}`; };

  if (gameId) return playGame(gameId);
  lobby();

  /* ---------------- lobby ---------------- */
  function lobby() {
    byId("lobby").hidden = false;
    let tc = localStorage.getItem("rf-vs-tc"); if (!info.timeControls.includes(tc)) tc = "10+0";
    const r = info.record, played = r.wins + r.draws + r.losses;
    byId("vsMe").innerHTML = `<div class="vs-stat"><b>${info.rating}</b><span>Game rating</span></div><div class="vs-stat"><b>${r.wins}</b><span>Wins</span></div><div class="vs-stat"><b>${r.draws}</b><span>Draws</span></div><div class="vs-stat"><b>${r.losses}</b><span>Losses</span></div>` +
      (played ? "" : `<p class="vs-first">Everyone starts at 800. Win to climb, and a win against a higher rated player counts more.</p>`);
    const tcs = byId("tcs");
    tcs.innerHTML = info.timeControls.map((t) => `<button class="vs-tc${t === tc ? " on" : ""}" data-tc="${t}" aria-pressed="${t === tc}"><b>${tcText(t)}</b><small>${TC_NAMES[t] || ""}</small></button>`).join("");
    tcs.querySelectorAll("button").forEach((b) => (b.onclick = () => { tc = b.dataset.tc; localStorage.setItem("rf-vs-tc", tc); tcs.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); }));
    if (info.current) byId("current").innerHTML = `<div class="panel vs-ask"><p>Your game against <b>${esc(info.current.opp)}</b> (${tcText(info.current.tc)}) is still going.</p><div class="choices"><a class="btn btn-gold btn-sm" href="versus.html?g=${esc(info.current.id)}">Back to your game</a></div></div>`;
    if (info.top && info.top.length) {
      byId("topPanel").hidden = false;
      byId("topList").innerHTML = info.top.map((p) => `<li class="${p.you ? "you" : ""}"><b>${esc(p.name)}${p.you ? " (you)" : ""}</b><span>${p.rating}</span><small class="muted">${p.games} game${p.games === 1 ? "" : "s"}</small></li>`).join("");
    }
    if (info.games.length) {
      byId("recentPanel").hidden = false;
      byId("recentList").innerHTML = info.games.map((g) => `<div class="vs-game ${g.out}"><span class="vs-out">${g.out === "win" ? "Won" : g.out === "loss" ? "Lost" : "Draw"}</span><span>vs <b>${esc(g.opp)}</b> <small class="muted">${g.white ? "as White" : "as Black"}, ${tcText(g.tc)}, ${{ checkmate: "checkmate", resign: "resigned", time: "on time", agreed: "agreed draw", stalemate: "stalemate", repetition: "repetition", fifty: "50-move rule", material: "not enough pieces", left: "left the game" }[g.reason] || ""}</small></span><span class="vs-chg">${g.change > 0 ? "+" : ""}${g.change || 0}</span></div>`).join("");
    }
    let ws = null, waiting = null, tries = 0, challenging = null;
    const asks = {};
    function drawAsks() {
      const box = byId("incoming"), list = Object.values(asks);
      box.innerHTML = list.map((a) => `<div class="panel vs-ask"><p><b>${esc(a.name)}</b> (${a.rating}) challenges you to a ${tcText(a.tc)} game.</p><div class="choices"><button class="btn btn-gold btn-sm" data-yes="${a.cid}">Play</button><button class="btn btn-ghost btn-sm" data-no="${a.cid}">No thanks</button></div></div>`).join("");
      box.querySelectorAll("[data-yes],[data-no]").forEach((b) => (b.onclick = () => { const cid = b.dataset.yes || b.dataset.no; delete asks[cid]; drawAsks(); ws.send(JSON.stringify({ t: "answer", cid, yes: !!b.dataset.yes })); }));
      document.title = list.length ? `Challenge from ${list[0].name} | Royal Fork` : "Play other members | Royal Fork Chess Coaching";
    }
    const err = (t) => (byId("lobbyErr").textContent = t || "");
    const setWait = (t) => { waiting = t; byId("waitBox").hidden = !t; byId("seekBtn").disabled = !!t; if (t) byId("waitText").textContent = `Waiting for another member to accept your ${tcText(t)} game...`; };
    function connect() {
      ws = new WebSocket(`${proto}//${location.host}/api/versus/lobby`);
      ws.onopen = () => { tries = 0; err(""); if (waiting) ws.send(JSON.stringify({ t: "seek", tc: waiting })); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === "start") { location.href = `versus.html?g=${m.game}`; return; }
        if (m.t === "error") return err(m.error);
        if (m.t === "challenged") { asks[m.cid] = m; return drawAsks(); }
        if (m.t === "withdrawn") { delete asks[m.cid]; return drawAsks(); }
        if (m.t === "declined") return err(`${m.name} said no thanks this time.`);
        if (m.t !== "lobby") return;
        setWait(m.mine); challenging = m.challenging;
        byId("peopleList").innerHTML = m.people.length ? m.people.map((p) => `<div class="vs-seek"><span><b>${esc(p.name)}</b> <small class="muted">${p.rating}</small></span><span>${p.sid === challenging ? "Waiting for an answer..." : ""}</span>${p.sid === challenging ? `<button class="btn btn-ghost btn-sm" data-unch="1">Take back</button>` : `<button class="btn btn-ghost btn-sm" data-ch="${p.sid}">Challenge</button>`}</div>`).join("")
          : `<p class="muted vs-empty">No other members are on this page right now.</p>`;
        byId("peopleList").querySelectorAll("[data-ch]").forEach((b) => (b.onclick = () => { err(""); ws.send(JSON.stringify({ t: "challenge", to: b.dataset.ch, tc })); }));
        byId("peopleList").querySelectorAll("[data-unch]").forEach((b) => (b.onclick = () => ws.send(JSON.stringify({ t: "unchallenge" }))));
        byId("onlineCount").textContent = m.online > 1 ? `${m.online} members here now` : "";
        byId("seekList").innerHTML = m.seeks.length ? m.seeks.map((s) => `<div class="vs-seek"><span><b>${esc(s.name)}</b> <small class="muted">${s.rating}</small></span><span>${tcText(s.tc)}</span><button class="btn btn-gold btn-sm" data-accept="${s.id}">Play</button></div>`).join("")
          : `<p class="muted vs-empty">No open games right now. Press <b>Find a game</b> and yours shows here for other members, or invite a friend.</p>`;
        byId("seekList").querySelectorAll("[data-accept]").forEach((b) => (b.onclick = () => { b.disabled = true; ws.send(JSON.stringify({ t: "accept", id: b.dataset.accept })); }));
      };
      ws.onclose = (e) => { if (e.code === 4000) return err("The lobby is open in another tab."); setTimeout(connect, Math.min(8000, 800 * 2 ** tries++)); };
    }
    connect();
    byId("seekBtn").onclick = () => { err(""); setWait(tc); if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "seek", tc })); };
    byId("cancelBtn").onclick = () => { setWait(null); if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "cancel" })); };
    byId("inviteBtn").onclick = async () => {
      err(""); byId("inviteBtn").disabled = true;
      try {
        const r = await api("/api/versus/invite", { tc }), link = `${location.origin}/versus.html?g=${r.game}`;
        const box = byId("inviteBox"); box.hidden = false;
        box.innerHTML = `<p>Send this link to another member. The game starts when they open it.</p><div class="vs-link"><input readonly value="${link}" aria-label="Invite link"><button class="btn btn-ghost btn-sm" id="copyLink">Copy</button></div><a class="btn btn-gold btn-sm" href="versus.html?g=${r.game}">Go to the game</a>`;
        byId("copyLink").onclick = () => { const i = box.querySelector("input"); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => (byId("copyLink").textContent = "Copied"), () => document.execCommand("copy")); };
      } catch (e) { err(e.message); }
      byId("inviteBtn").disabled = false;
    };
  }

  /* ---------------- a live game ---------------- */
  function playGame(id) {
    byId("gameView").hidden = false;
    let G = null, ws = null, tries = 0, offset = 0, sentPly = -1, done = false, review = null;
    // after the game: step through the moves (ply 0 is the start position)
    function goTo(n) {
      n = Math.max(0, Math.min(G.moves.length, n)); review = n;
      let s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
      for (let i = 0; i < n; i++) { const u = G.moves[i], m = Chess.legal(s).find((x) => uci(x) === u); if (!m) break; s = Chess.make(s, m); }
      const u = n ? G.moves[n - 1] : null;
      board.set(s, { last: u ? [Chess.sq(u.slice(0, 2)), Chess.sq(u.slice(2, 4))] : [] }); caps(s); moves();
      byId("reviewAt").textContent = n ? `Move ${Math.ceil(n / 2)}${n % 2 ? "" : "..."} ${G.sans[n - 1]}` : "Start";
    }
    byId("reviewBar").querySelectorAll("[data-rv]").forEach((b) => (b.onclick = () => { if (!G || G.status !== "over") return; const at = review == null ? G.moves.length : review; goTo({ first: 0, prev: at - 1, next: at + 1, last: G.moves.length }[b.dataset.rv]); }));
    document.addEventListener("keydown", (e) => { if (!G || G.status !== "over" || /input|textarea/i.test(e.target.tagName)) return; const at = review == null ? G.moves.length : review; if (e.key === "ArrowLeft") goTo(at - 1); if (e.key === "ArrowRight") goTo(at + 1); });
    const board = Board(byId("gameBoard"), { side: () => (G ? G.you : "w"), onMove: (m) => move(m), premove: () => !!(G && G.status === "live") });
    const status = (t) => (byId("gameStatus").textContent = t);
    const note = (h) => (byId("gameNote").innerHTML = h || "");
    byId("sayBox").innerHTML = info.sayings.map((s, i) => `<button class="vs-chip" data-i="${i}">${esc(s)}</button>`).join("");
    byId("sayBox").querySelectorAll("button").forEach((b) => (b.onclick = () => ws && ws.readyState === 1 && ws.send(JSON.stringify({ t: "say", i: +b.dataset.i }))));
    const sendMsg = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));
    function connect() {
      ws = new WebSocket(`${proto}//${location.host}/api/versus/ws?g=${encodeURIComponent(id)}${watch ? "&watch=1" : ""}`);
      ws.onopen = () => (tries = 0);
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === "say") return bubble(m);
        if (m.t === "state") show(m);
      };
      ws.onclose = (e) => {
        if (e.code === 4000) { status("This game is open in another tab."); board.lock(true); return; }
        if (!G && tries > 1) { status("This game could not be opened."); note(`It may have ended, or it is between two other players. <a href="versus.html">Back to the lobby</a>`); return; }
        if (G && G.status === "over") return;
        status("Reconnecting..."); setTimeout(connect, Math.min(8000, 600 * 2 ** tries++));
      };
    }
    function bubble(m) {
      const mine = G && m.from === G.you, el = document.createElement("div");
      el.className = "vs-bubble" + (mine ? " mine" : ""); el.textContent = `${mine ? "You" : ((m.from === "w" ? G.white : G.black) || {}).name}: ${info.sayings[m.i]}`;
      const box = byId("gameNote"); box.appendChild(el); setTimeout(() => el.remove(), 6000);
    }
    const opp = () => (G.you === "w" ? G.black : G.white) || { name: "Waiting for a player", rating: "" };
    const mine = () => (G.you === "w" ? G.white : G.black);
    function show(m) {
      const first = !G; G = m; offset = m.now - Date.now(); sentPly = -1; review = null;
      const s = Chess.fromFEN(m.fen), last = m.moves.length ? m.moves[m.moves.length - 1] : null;
      board.set(s, { flip: m.you === "b", last: last ? [Chess.sq(last.slice(0, 2)), Chess.sq(last.slice(2, 4))] : [] });
      if (first) history.replaceState(null, "", `versus.html?g=${id}${watch ? "&watch=1" : ""}`);
      const spect = m.you === "s";
      if (spect) { // a coach watching: White at the bottom, no buttons
        byId("oppDot").className = "dot off"; document.querySelector(".player-tag .dot.you") && (document.querySelector(".player-tag .dot.you").className = "dot off");
        byId("oppName").textContent = (m.black || {}).name || ""; byId("oppRating").textContent = (m.black || {}).rating || "";
        byId("myName").textContent = (m.white || {}).name || ""; byId("myRating").textContent = (m.white || {}).rating || "";
        byId("gameMeta").textContent = `${tcText(m.tc)} | Watching`; byId("liveBtns").hidden = true; byId("overBtns").hidden = true; byId("sayBox").hidden = true;
        board.lock(true); moves(); caps(s);
        const who = { "1-0": `${m.white.name} won`, "0-1": `${m.black.name} won`, "1/2-1/2": "Draw", aborted: "Game called off" }[m.result];
        status(m.status === "over" ? `${who}${m.reason && m.result !== "aborted" ? ` (${m.reason})` : ""}.` : `${s.turn === "w" ? m.white.name : m.black.name} to move`);
        byId("reviewBar").hidden = m.status !== "over" || !m.moves.length; tick(); return;
      }
      byId("oppName").textContent = opp().name; byId("oppRating").textContent = opp().rating || "";
      byId("myName").textContent = `${mine().name} (you)`; byId("myRating").textContent = mine().rating;
      byId("oppDot").className = "dot " + (m.oppHere ? "on" : "off");
      byId("gameMeta").textContent = `${tcText(m.tc)} | You are ${m.you === "w" ? "White" : "Black"}`;
      moves(); caps(s);
      const myTurn = s.turn === m.you, live = m.status === "live";
      document.title = live && myTurn ? `Your move | ${opp().name}` : m.status === "over" ? "Game over | Royal Fork" : `Playing ${opp().name} | Royal Fork`;
      board.lock(!live || !myTurn);
      if (!live) board.clearPremove();
      byId("liveBtns").hidden = m.status === "over"; byId("overBtns").hidden = m.status !== "over";
      byId("drawBtn").disabled = !live || m.moves.length < 2;
      byId("resignBtn").textContent = m.moves.length < 2 ? "Abort" : "Resign";
      byId("drawBtn").textContent = m.draw === m.you ? "Draw offered" : "Offer draw";
      if (m.status === "waiting") {
        status("Waiting for your friend");
        note(`<p>Send this link to another member. The game starts when they open it.</p><div class="vs-link"><input readonly value="${location.origin}/versus.html?g=${id}" aria-label="Invite link"></div>`);
      } else if (live) {
        status(myTurn ? (Chess.inCheck(s) ? "Check! Your move." : "Your move.") : `${opp().name} is thinking...`);
        let n = "";
        if (m.draw && m.draw !== m.you) n += `<div class="vs-offer"><b>${esc(opp().name)} offers a draw.</b><button class="btn btn-gold btn-sm" id="accDraw">Accept</button><button class="btn btn-ghost btn-sm" id="decDraw">No thanks</button></div>`;
        if (!m.oppHere && m.goneSince) n += `<p class="vs-gone" id="goneLine">${esc(opp().name)} left the game.</p>`;
        if (m.watching) n += `<p class="muted">A coach is watching this game.</p>`;
        if (m.firstBy) n += `<p class="muted">${m.moves.length === 0 ? "White" : "Black"} has until the countdown ends to make the first move, or the game is called off.</p>`;
        note(n);
        if (byId("accDraw")) { byId("accDraw").onclick = () => sendMsg({ t: "draw" }); byId("decDraw").onclick = () => sendMsg({ t: "decline" }); }
      } else {
        board.lock(true); done = true;
        if (m.result !== "aborted") try { localStorage.setItem("rf-vsday", JSON.stringify(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()))); } catch (e) {} // the dashboard goal byId("reviewBar").hidden = !m.moves.length; if (!byId("reviewAt").textContent) byId("reviewAt").textContent = "Review the game";
        const won = (m.result === "1-0" && m.you === "w") || (m.result === "0-1" && m.you === "b");
        const why = { checkmate: "by checkmate", resign: "by resignation", time: "on time", left: "because the other player left", agreed: "by agreement", stalemate: "by stalemate", repetition: "by repetition", fifty: "by the 50-move rule", material: "with not enough pieces to checkmate" }[m.reason] || "";
        if (m.result === "aborted") status(m.reason === "nomove" ? "Game called off: the first move was not made in time." : "Game called off.");
        else status(m.result === "1/2-1/2" ? `Draw ${why}.` : won ? `You won ${why}!` : `${opp().name} won ${why}.`);
        const ch = m.change && m.change[m.you];
        note(m.result === "aborted" ? "" : `<p class="vs-result">${ch != null ? `Game rating: <b>${mine().rating + ch}</b> (${ch > 0 ? "+" : ""}${ch})` : ""}</p>`);
        const rb = byId("rematchBtn");
        rb.hidden = m.result === "aborted";
        if (m.next) { location.href = `versus.html?g=${m.next}`; return; }
        rb.textContent = m.rematch[m.you] ? "Waiting for them..." : m.rematch[m.you === "w" ? "b" : "w"] ? "Accept rematch" : "Rematch";
        rb.disabled = !!m.rematch[m.you];
      }
      tick();
    }
    function moves() {
      let html = "";
      const cell = (i) => (G.sans[i] ? `<span data-ply="${i + 1}" class="${review === i + 1 ? "on" : ""}">${G.sans[i]}</span>` : "<span></span>");
      for (let i = 0; i < G.sans.length; i += 2) html += `<span class="mn">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}`;
      const ml = byId("moveList"); ml.innerHTML = html; if (review == null) ml.scrollTop = ml.scrollHeight;
      if (G.status === "over") ml.querySelectorAll("[data-ply]").forEach((x) => (x.onclick = () => goTo(+x.dataset.ply)));
    }
    function caps(s) {
      const start = { p: 8, n: 2, b: 2, r: 2, q: 1 }, val = { p: 1, n: 3, b: 3, r: 5, q: 9 }, cnt = { w: {}, b: {} };
      for (const p of s.b) if (p && !"kK".includes(p)) { const c = p === p.toUpperCase() ? "w" : "b"; cnt[c][p.toLowerCase()] = (cnt[c][p.toLowerCase()] || 0) + 1; }
      const took = (c) => { const o = c === "w" ? "b" : "w"; let out = "", pts = 0; for (const t of "qrbnp") { const n = Math.max(0, start[t] - (cnt[o][t] || 0)); pts += n * val[t]; out += pieceHTML(o === "w" ? t.toUpperCase() : t).repeat(n); } return { out, pts }; };
      const bot = G.you === "b" ? "b" : "w", a = took(bot), b = took(bot === "w" ? "b" : "w"), d = a.pts - b.pts;
      byId("capsBottom").innerHTML = a.out + (d > 0 ? ` <em>+${d}</em>` : "");
      byId("capsTop").innerHTML = b.out + (d < 0 ? ` <em>+${-d}</em>` : "");
    }
    function move(m) {
      if (!G || G.status !== "live") return;
      const ply = G.moves.length; if (sentPly === ply) return; sentPly = ply;
      board.lock(true); status(`${opp().name} is thinking...`);
      sendMsg({ t: "move", uci: uci(m), ply });
    }
    const fmt = (ms) => { ms = Math.max(0, ms); const t = Math.ceil(ms / 100) / 10; if (t < 10) return t.toFixed(1); const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
    function tick() {
      if (!G) return;
      const turn = G.fen.split(" ")[1], now = Date.now() + offset;
      const left = (c) => G.clock[c] - (G.status === "live" && G.clockOn && turn === c ? now - G.turnAt : 0);
      const bot = G.you === "b" ? "b" : "w", top = bot === "w" ? "b" : "w";
      for (const [el, c] of [[byId("clockTop"), top], [byId("clockBottom"), bot]]) {
        const ms = left(c); el.textContent = fmt(ms);
        el.classList.toggle("run", G.status === "live" && turn === c && G.clockOn); el.classList.toggle("low", ms < 20000 && G.status !== "over");
      }
      if (G.status === "live" && G.firstBy) { const s = Math.max(0, Math.ceil((G.firstBy - now) / 1000)); byId(turn === bot ? "clockBottom" : "clockTop").textContent = `${s}s`; }
      const gl = byId("goneLine");
      if (gl && G.goneSince) {
        const wait = Math.ceil((G.goneSince + 60000 - now) / 1000);
        const h = wait > 0 ? `${esc(opp().name)} left the game. If they are not back in ${wait} s, you can claim the win.` : `${esc(opp().name)} left the game. <button class="btn btn-gold btn-sm" id="claimBtn">Claim the win</button>`;
        if (gl.dataset.h !== h) { gl.dataset.h = h; gl.innerHTML = h; }
        if (byId("claimBtn")) byId("claimBtn").onclick = () => sendMsg({ t: "claim" });
      }
    }
    setInterval(tick, 200);
    byId("drawBtn").onclick = () => { if (G && G.draw !== G.you) sendMsg({ t: "draw" }); };
    byId("resignBtn").onclick = () => { if (!G) return; if (G.moves.length < 2) return sendMsg({ t: "abort" }); if (confirm("Resign this game?")) sendMsg({ t: "resign" }); };
    byId("rematchBtn").onclick = () => sendMsg({ t: "rematch" });
    connect();
  }
})();
