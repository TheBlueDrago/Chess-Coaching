// Members vs members, end to end on the local dev server (npx wrangler dev --port 8799 --var MAINTENANCE:0):
// two members meet in the lobby, play a checkmate, rematch with colors swapped, a free account and a third
// member are kept out, an invite link works, illegal and out-of-turn moves are refused, abort and resign.
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", WSB = BASE.replace(/^http/, "ws");
let fails = 0;
const ok = (c, t) => { console.log((c ? "PASS " : "FAIL ") + t); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { cwd: __dirname + "/..", stdio: "ignore" });

async function signup(name, member) {
  const email = name.toLowerCase().replace(/\W/g, "") + Date.now() + "@example.com";
  const r = await fetch(BASE + "/api/signup", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ name, email, password: "password123", agree: true, age: 12 }) });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  if (member) db(`UPDATE users SET plan = 'master', plan_until = '2099-01-01' WHERE email = '${email}'`);
  return { name, email, cookie };
}
const get = (u, p) => fetch(BASE + p, { headers: { cookie: u.cookie } }).then(async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
const post = (u, p, body) => fetch(BASE + p, { method: "POST", headers: { cookie: u.cookie, "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));

function sock(u, path) {
  const ws = new WebSocket(WSB + path, { headers: { cookie: u.cookie } }), q = [], waiters = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); q.push(m); if (m.t === "state") c.last = m; if (m.t === "lobby") c.lobby = m; waiters.splice(0).forEach((w) => w()); };
  const c = { ws, q, closed: null, send: (m) => ws.send(JSON.stringify(m)),
    open: () => new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws error")); }),
    // the next message that passes the test (state messages build up; keep the newest that matches)
    wait: async (test, ms = 4000) => { const end = Date.now() + ms; for (;;) { const i = q.findIndex(test); if (i >= 0) return q.splice(0, i + 1).pop(); if (Date.now() > end) return null; await new Promise((r) => { waiters.push(r); setTimeout(r, 200); }); } } };
  ws.onclose = (e) => (c.closed = e.code);
  return c;
}
const state = (pred) => (m) => m.t === "state" && pred(m);

(async () => {
  const A = await signup("Alice Rook", true), B = await signup("Bobby Knight", true), C = await signup("Cara Free", false), D = await signup("Dan Third", true);
  const meA = await get(A, "/api/versus/me");
  ok(meA.rating === 800 && meA.name === "Alice R." && meA.timeControls.includes("5+0"), "a member starts at 800 with a short name (" + meA.name + ")");
  ok((await get(C, "/api/versus/me")).status === 403, "a free account cannot play members");

  // lobby: A posts a 5+0 game, B sees it and accepts
  const la = sock(A, "/api/versus/lobby"), lb = sock(B, "/api/versus/lobby");
  await la.open(); await lb.open();
  la.send({ t: "seek", tc: "5+0" });
  const seen = await lb.wait((m) => m.t === "lobby" && m.seeks.some((s) => s.name === "Alice R."));
  ok(!!seen && seen.seeks.find((s) => s.name === "Alice R.").tc === "5+0", "the other member sees the open game");
  const mineA = await la.wait((m) => m.t === "lobby" && m.mine === "5+0");
  ok(!!mineA && !mineA.seeks.some((s) => s.name === "Alice R."), "your own open game is not listed to you");
  lb.send({ t: "accept", id: seen.seeks.find((s) => s.name === "Alice R.").id });
  const sa = await la.wait((m) => m.t === "start"), sb = await lb.wait((m) => m.t === "start");
  ok(sa && sb && sa.game === sb.game, "both players are sent to the same game");
  // a direct challenge to a member who is here: first a no, then a yes
  const bSid = (await la.wait((m) => m.t === "lobby" && m.people.some((p) => p.name === "Bobby K."))).people.find((p) => p.name === "Bobby K.").sid;
  la.send({ t: "challenge", to: bSid, tc: "10+0" });
  const ask1 = await lb.wait((m) => m.t === "challenged");
  ok(ask1 && ask1.name === "Alice R." && ask1.tc === "10+0", "the challenged member is asked, with the time control");
  lb.send({ t: "answer", cid: ask1.cid, yes: false });
  ok(!!(await la.wait((m) => m.t === "declined")), "saying no tells the challenger");
  la.send({ t: "challenge", to: bSid, tc: "10+0" });
  const again = await la.wait((m) => m.t === "error");
  ok(again && /said no thanks/.test(again.error) && !(await lb.wait((m) => m.t === "challenged", 600)), "no asking the same member again right after a no");
  const aSid = lb.lobby.people.find((p) => p.name === "Alice R.").sid;
  lb.send({ t: "challenge", to: aSid, tc: "3+2" });
  const ask2 = await la.wait((m) => m.t === "challenged");
  la.send({ t: "answer", cid: ask2.cid, yes: true });
  const ca = await la.wait((m) => m.t === "start"), cb = await lb.wait((m) => m.t === "start");
  ok(ca && cb && ca.game === cb.game, "saying yes starts a game for both");
  la.ws.close(); lb.ws.close();

  const g = sa.game, ga = sock(A, "/api/versus/ws?g=" + g), gb = sock(B, "/api/versus/ws?g=" + g);
  await ga.open(); await gb.open();
  const s0 = await ga.wait(state((m) => m.oppHere));
  ok(s0 && s0.status === "live" && s0.tc === "5+0" && s0.clock.w === 300000, "the game is live with 5 minute clocks");
  const white = s0.you === "w" ? ga : gb, black = s0.you === "w" ? gb : ga;
  const curA = (await get(A, "/api/versus/me")).current;
  ok(curA && [g, ca.game].includes(curA.id) && curA.opp === "Bobby K.", "the lobby knows about your game in progress");
  // a third member cannot get in
  const gd = sock(D, "/api/versus/ws?g=" + g); await gd.open().catch(() => {}); await sleep(600);
  ok(gd.ws.readyState !== 1, "a third member cannot join a game between two others");
  const gd2 = sock(D, "/api/versus/ws?g=" + g + "&watch=1"); await gd2.open().catch(() => {}); await sleep(500);
  ok(gd2.ws.readyState !== 1, "a member who is not a coach cannot watch");
  // a coach can watch: sees the game, cannot move, and the players are told
  const E = await signup("Coach Watcher", false);
  db(`INSERT INTO teachers (user_id, name, active, created_at) SELECT id, 'Coach Watcher', 1, '2026-12-08' FROM users WHERE email = '${E.email}'`);
  const liveList = (await fetch(BASE + "/api/admin/overview", { headers: { "x-admin-key": "local-test-key-123" } }).then((r) => r.json())).liveGames || [];
  ok(liveList.some((x) => x.id === g), "the coach page lists the live game");
  const ge = sock(E, "/api/versus/ws?g=" + g + "&watch=1"); await ge.open();
  const seenE = await ge.wait(state(() => true));
  ok(seenE && seenE.you === "s", "a coach can watch a live game");
  ok(!!(await ga.wait(state((m) => m.watching === 1))), "the players see that a coach is watching");
  ge.send({ t: "move", uci: "e2e4", ply: 0 }); await sleep(400);
  ok(ge.last.moves.length === 0, "a watching coach cannot move");

  black.send({ t: "move", uci: "e7e5", ply: 0 }); await sleep(400);
  ok(white.last.moves.length === 0 && black.last.moves.length === 0, "a move out of turn is refused");
  white.send({ t: "move", uci: "e2e5", ply: 0 }); await sleep(400);
  ok(white.last.moves.length === 0, "an illegal move is refused");
  white.send({ t: "say", i: 0 });
  ok(!!(await black.wait((m) => m.t === "say" && m.i === 0)), "a friendly preset message reaches the other player");
  // fool's mate
  const play = async (who, uci, ply) => { who.send({ t: "move", uci, ply }); return white.wait(state((m) => m.moves.length === ply + 1)); };
  await play(white, "f2f3", 0); await play(black, "e7e5", 1); await play(white, "g2g4", 2);
  const fin = await play(black, "d8h4", 3);
  ok(fin && fin.status === "over" && fin.result === "0-1" && fin.reason === "checkmate", "checkmate ends the game for Black");
  ok(fin && fin.change && fin.change.w === -16 && fin.change.b === 16, "ratings move 16 points between equal players");
  ok(fin && fin.sans.join(" ") === "f3 e5 g4 Qh4#", "the moves are saved in chess notation (" + (fin && fin.sans.join(" ")) + ")");
  const meB = await get(black === gb ? B : A, "/api/versus/me");
  ok(!meB.current || meB.current.id !== g, "a finished game is no longer listed as in progress");
  ok(meB.rating === 816 && meB.record.wins === 1 && meB.games[0].out === "win" && meB.games[0].reason === "checkmate", "the winner's rating and recent games are updated");

  // rematch with colors swapped
  white.send({ t: "rematch" }); await black.wait(state((m) => m.rematch && Object.keys(m.rematch).length === 1));
  black.send({ t: "rematch" });
  const re = await white.wait(state((m) => !!m.next));
  ok(!!re && /^[a-f0-9]{12}$/.test(re.next) && re.next !== g, "both pressing Rematch starts a new game");
  ga.ws.close(); gb.ws.close();
  const ra = sock(A, "/api/versus/ws?g=" + re.next); await ra.open();
  const rs = await ra.wait(state(() => true));
  ok(rs && rs.you !== s0.you, "the rematch swaps colors");
  ra.send({ t: "abort" }); const ab = await ra.wait(state((m) => m.status === "over"));
  ok(ab && ab.result === "aborted", "a game can be called off before the first moves");
  ra.ws.close();

  // invite link: A makes one, B opens it
  ok((await post(A, "/api/versus/invite", { tc: "9+9" })).status === 400, "an unknown time control is refused");
  const inv = await post(A, "/api/versus/invite", { tc: "10+0" });
  const ia = sock(A, "/api/versus/ws?g=" + inv.game); await ia.open();
  const w0 = await ia.wait(state(() => true));
  ok(w0 && w0.status === "waiting", "an invite waits for the friend");
  const ib = sock(B, "/api/versus/ws?g=" + inv.game); await ib.open();
  const live = await ia.wait(state((m) => m.status === "live"));
  ok(!!live && live.oppHere, "the friend opening the link starts the game");
  const iw = live.you === "w" ? ia : ib, ibk = live.you === "w" ? ib : ia;
  iw.send({ t: "move", uci: "e2e4", ply: 0 }); await ia.wait(state((m) => m.moves.length === 1));
  ibk.send({ t: "move", uci: "e7e5", ply: 1 }); await ia.wait(state((m) => m.moves.length === 2));
  iw.send({ t: "draw" }); const offer = await ibk.wait(state((m) => m.draw === "w"));
  ok(!!offer, "a draw offer reaches the other player");
  ibk.send({ t: "decline" }); ok(!!(await iw.wait(state((m) => m.draw === null && m.moves.length === 2))), "a draw offer can be declined");
  ibk.send({ t: "resign" }); const rz = await ia.wait(state((m) => m.status === "over"));
  ok(rz && rz.reason === "resign" && rz.result === "1-0", "resigning gives the other player the win");
  ia.ws.close(); ib.ws.close();

  // a coach can turn member games off for a student, and back on (the coach page shows games played)
  const K = (p, b) => fetch(BASE + p, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", "x-admin-key": "local-test-key-123" }, body: b ? JSON.stringify(b) : undefined }).then((r) => r.json());
  const row = (await K("/api/admin/overview")).users.find((x) => x.email === D.email);
  ok(row && row.games_played === 0 && row.pvp_off === 0, "the coach page lists member games for each student");
  await K("/api/admin/games-off", { id: row.id, off: true });
  const offMe = await get(D, "/api/versus/me");
  ok(offMe.status === 403 && /turned off/.test(offMe.error || ""), "a student with member games turned off is kept out");
  await K("/api/admin/games-off", { id: row.id, off: false });
  ok((await get(D, "/api/versus/me")).status === 200, "turning member games back on lets the student play again");

  for (const u of [A, B, C, D]) db(`DELETE FROM games WHERE white_id IN (SELECT id FROM users WHERE email = '${u.email}') OR black_id IN (SELECT id FROM users WHERE email = '${u.email}')`);
  db(`DELETE FROM teachers WHERE user_id IN (SELECT id FROM users WHERE email = '${E.email}')`);
  console.log(fails ? `${fails} VERSUS CHECKS FAILED` : "VERSUS CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
