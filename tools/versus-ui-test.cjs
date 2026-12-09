// The versus page in headless Edge (muted): two members in separate sessions, one posts a game in the lobby,
// the other presses Play, both land on the board, moves are made by clicking squares, clocks run, resign ends it.
// Run against the local dev server. Screenshots go to the folder given as the second argument (optional).
const { spawn, execSync } = require("child_process"); const fs = require("fs");
const BASE = process.argv[2] || "http://localhost:8799", OUT = process.argv[3] || "", CC = __dirname + "/..";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9400 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfts${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kill = () => { try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfts${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch (e) {} };
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { cwd: CC, stdio: "ignore" });
let fails = 0; const ok = (c, t) => { console.log((c ? "PASS " : "FAIL ") + t); if (!c) fails++; };
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {}, errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); if (m.method === "Runtime.exceptionThrown") errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  async function tab(width) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, S); await send("Runtime.enable", {}, S);
    await send("Emulation.setDeviceMetricsOverride", { width, height: width < 500 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 500 }, S);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, S);
    const js = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }, S)).result?.value;
    const go = async (u) => { await send("Page.navigate", { url: BASE + u }, S); await sleep(1800); };
    const shot = async (name) => { if (!OUT) return; const v = await send("Page.captureScreenshot", { format: "png" }, S); fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(v.data, "base64")); };
    return { S, js, go, shot };
  }
  const A = await tab(1280), B = await tab(390);
  const mk = async (t, name) => {
    await t.go("/login"); const em = name.split(" ")[0].toLowerCase() + Date.now() + "@example.com";
    await t.js(`fetch("/api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "${name}", email: "${em}", password: "password123", agree: true, age: 11 }) }).then((r) => r.status)`);
    db(`UPDATE users SET plan = 'starter', plan_until = '2099-01-01' WHERE email = '${em}'`); return em;
  };
  const ea = await mk(A, "Maya Lopez"), eb = await mk(B, "Theo Park");
  await A.go("/versus.html"); await B.go("/versus.html");
  ok(await A.js(`!document.getElementById("lobby").hidden && document.querySelectorAll("#tcs button").length === 5`), "the lobby shows five time controls");
  ok(await A.js(`document.querySelector("#vsMe").textContent.includes("800")`), "the lobby shows the game rating");
  await sleep(800); await B.js(`document.querySelector("#peopleList [data-ch]").click()`); await sleep(1000);
  ok((await A.js(`document.getElementById("incoming").textContent`)).includes("Theo P. (800) challenges you"), "a challenge shows on the other member's lobby");
  await A.shot("challenge-desktop");
  await A.js(`document.querySelector("#incoming [data-no]").click()`); await sleep(900);
  ok((await B.js(`document.getElementById("lobbyErr").textContent`)).includes("said no thanks"), "No thanks tells the challenger");
  await A.js(`document.querySelector('#tcs [data-tc="3+2"]').click(); document.getElementById("seekBtn").click()`); await sleep(1200);
  ok(await A.js(`!document.getElementById("waitBox").hidden`), "Find a game shows the waiting line");
  ok(await B.js(`document.querySelector("#seekList").textContent.includes("Maya L.")`), "the other member sees the open game");
  await B.shot("lobby-phone"); await A.shot("lobby-desktop");
  await B.js(`document.querySelector("#seekList [data-accept]").click()`); await sleep(3000);
  ok(await A.js(`location.search.startsWith("?g=") && !document.getElementById("gameView").hidden`) && await B.js(`location.search.startsWith("?g=")`), "both players land on the game");
  const aw = await A.js(`document.getElementById("gameMeta").textContent.includes("White")`), W = aw ? A : B, Bk = aw ? B : A;
  const click = (t, sq) => t.js(`(() => { const b = [...document.querySelectorAll("#gameBoard .sq")].find((x) => x._i === Chess.sq("${sq}")); b.click(); return true; })()`);
  const mv = async (t, a, b) => { await click(t, a); await sleep(150); await click(t, b); await sleep(900); };
  await mv(W, "e2", "e4"); await mv(Bk, "e7", "e5"); await mv(W, "g1", "f3");
  ok((await Bk.js(`document.getElementById("moveList").textContent`)).includes("Nf3"), "moves made by clicking show on the other board");
  ok(await W.js(`document.getElementById(document.getElementById("gameMeta").textContent.includes("White") ? "clockTop" : "clockBottom").classList.contains("run")`), "the clock of the player to move is running");
  await W.js(`document.querySelector('#sayBox [data-i="0"]').click()`); await sleep(700);
  ok((await Bk.js(`document.getElementById("gameNote").textContent`)).includes("Good luck!"), "a preset message shows for the other player");
  await W.shot(W === A ? "game-desktop" : "game-phone"); await Bk.shot(Bk === A ? "game-desktop" : "game-phone");
  { // a coach watching the game
    const C = await tab(1280), ec = await mk(C, "Coach Tester");
    db(`INSERT INTO teachers (user_id, name, active, created_at) SELECT id, 'Coach Tester', 1, '2026-12-08' FROM users WHERE email = '${ec}'`);
    const gq = await A.js("location.search");
    await C.go("/versus.html" + gq + "&watch=1"); await sleep(800);
    const st = await C.js(`document.getElementById("gameStatus").textContent + " / " + document.getElementById("gameMeta").textContent + " / " + document.getElementById("clockBottom").textContent`);
    ok(st.includes("to move") && st.includes("Watching") && st.includes(":") && await C.js(`document.getElementById("liveBtns").hidden && document.getElementById("sayBox").hidden`), "a coach can watch, with clocks and no buttons (" + st + ")");
    ok((await W.js(`document.getElementById("gameNote").textContent`)).includes("A coach is watching"), "the players see that a coach is watching");
    await C.shot("watch-desktop");
    db(`DELETE FROM teachers WHERE user_id IN (SELECT id FROM users WHERE email = '${ec}')`);
  }
  await Bk.js(`window.confirm = () => true; document.getElementById("resignBtn").click()`); await sleep(1500);
  ok((await W.js(`document.getElementById("gameStatus").textContent`)).startsWith("You won by resignation"), "resigning shows the win to the other player");
  ok(await W.js(`!document.getElementById("overBtns").hidden && document.getElementById("gameNote").textContent.includes("Game rating")`), "the result shows Rematch and the new game rating");
  await W.shot(W === A ? "over-desktop" : "over-phone");
  await W.js(`document.querySelector('#reviewBar [data-rv="first"]').click()`); await sleep(200);
  const atStart = await W.js(`document.querySelectorAll("#gameBoard .sq").length === 64 && Chess.toFEN(Board ? Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1") : null) && document.getElementById("reviewAt").textContent`);
  await W.js(`document.querySelector('#reviewBar [data-rv="next"]').click()`); await sleep(200);
  ok(atStart === "Start" && (await W.js(`document.getElementById("reviewAt").textContent`)) === "Move 1 e4", "the finished game can be stepped through move by move");
  ok(await B.js(`document.documentElement.scrollWidth <= innerWidth + 1`), "no sideways scroll on a 390 px phone");
  ok(!errs.length, "no script errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  for (const em of [ea, eb]) db(`DELETE FROM games WHERE white_id IN (SELECT id FROM users WHERE email = '${em}') OR black_id IN (SELECT id FROM users WHERE email = '${em}')`);
  console.log(fails ? `${fails} VERSUS PAGE CHECKS FAILED` : "VERSUS PAGE CHECKS PASSED");
  kill(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); kill(); process.exit(1); });
