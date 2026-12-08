// Dragging pieces (mouse and phone touch) and pre-moves, on the assessment page of a LOCAL server.
// Headless and muted. node tools/board-test.cjs http://localhost:8799
const { spawn, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9600 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfbt${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
function cleanup() { try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfbt${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`); } catch (e) {} }
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, S);
  const js = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, S)).result?.value;
  const go = async (path) => { await send("Page.navigate", { url: BASE + path }, S); await sleep(2200); };
  const center = (sq) => js(`(() => { const b = [...document.querySelectorAll("#gameBoard .sq")].find((x) => x.getAttribute("aria-label").startsWith("${sq}")); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const mouseDrag = async (a, b) => {
    const A = await center(a), B = await center(b);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: A.x, y: A.y }, S);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: A.x, y: A.y, button: "left", clickCount: 1 }, S);
    for (let k = 1; k <= 8; k++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: A.x + ((B.x - A.x) * k) / 8, y: A.y + ((B.y - A.y) * k) / 8, button: "left", buttons: 1 }, S);
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: B.x, y: B.y, button: "left", clickCount: 1 }, S);
  };
  const touchDrag = async (a, b) => {
    const A = await center(a), B = await center(b);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: A.x, y: A.y }] }, S);
    for (let k = 1; k <= 10; k++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: A.x + ((B.x - A.x) * k) / 10, y: A.y + ((B.y - A.y) * k) / 10 }] }, S); await sleep(16); }
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }, S);
  };
  const tap = async (sq) => { const A = await center(sq); await send("Input.dispatchMouseEvent", { type: "mousePressed", x: A.x, y: A.y, button: "left", clickCount: 1 }, S); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: A.x, y: A.y, button: "left", clickCount: 1 }, S); };

  // sign in (the assessment needs an account)
  await go("/login");
  await js(`fetch("/api/signup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Board Kid",email:"b${Date.now()}@example.com",password:"password123",agree:true,age:10})}).then(r=>r.status)`);

  // desktop: drag with the mouse
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, S);
  await go("/assessment?test&mute");
  ok(await js(`!document.querySelector(".color-btn") && !!document.getElementById("startGameBtn")`), "the assessment no longer asks for a color");
  await js(`window.__as.startGame("w")`); await sleep(300);
  await mouseDrag("e2", "e4"); await sleep(400);
  ok((await js(`window.__as.G.moves[0]`)) === "e2e4", "dragging a piece with the mouse plays the move");
  ok(await js(`!document.querySelector(".drag-ghost")`), "the dragged piece goes away after the drop");
  // a drag to an illegal square does nothing
  await sleep(600);
  const before = await js(`window.__as.G.moves.length`);
  await mouseDrag("d2", "d5"); await sleep(300);
  ok((await js(`window.__as.G.moves.length`)) === before, "an illegal drag is ignored");

  // pre-move: play Black, queue a move while the bot is thinking, it is played on our turn
  await go("/assessment?test&mute");
  await js(`window.__as.startGame("b")`); await sleep(50);
  await tap("e7"); await tap("e5"); await sleep(50);
  ok(await js(`document.querySelectorAll("#gameBoard .sq.pre").length === 2`), "a pre-move is shown on the board while the bot thinks");
  await sleep(1800);
  ok((await js(`window.__as.G.moves[1]`)) === "e7e5", "the pre-move is played as soon as it is your turn (" + (await js(`window.__as.G.moves.join(" ")`)) + ")");
  // a pre-move by dragging
  await sleep(1500);
  const n2 = await js(`window.__as.G.moves.length`);
  if ((await js(`window.__as.G.s.turn`)) === "b") { await mouseDrag("b8", "c6"); await sleep(300); }
  ok((await js(`window.__as.G.moves.length`)) > n2, "dragging works for Black too");

  // the bot's strength comes from the puzzles: 200 to 1800
  const low = await js(`window.__as.botFor(new Array(12).fill(false))`), high = await js(`window.__as.botFor(new Array(12).fill(true))`);
  ok(low === 200 && high === 1800, `bot strength follows the puzzles (none solved: ${low}, all solved: ${high})`);
  const gs = await js(`[window.__as.gameScore(0, new Array(30).fill(20), 1600).score, window.__as.gameScore(0, new Array(30).fill(220), 1600).score]`);
  ok(gs[0] > gs[1] + 300, "careful play scores much higher than careless play, even in a loss");

  // phone: dragging with a finger plays the move and does not scroll the page
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 2, mobile: true }, S);
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, S);
  await go("/assessment?test&mute");
  await js(`window.__as.startGame("w")`); await sleep(300);
  await js(`document.getElementById("gameBoard").scrollIntoView({ block: "center" })`); await sleep(200);
  const y0 = await js(`scrollY`);
  await touchDrag("g1", "f3"); await sleep(400);
  ok((await js(`window.__as.G.moves[0]`)) === "g1f3", "dragging with a finger on a phone plays the move");
  ok(Math.abs((await js(`scrollY`)) - y0) < 2, "the page does not scroll while dragging a piece");
  console.log(fails ? fails + " FAILED" : "BOARD CHECKS PASSED");
  ws.close(); cleanup(); process.exit(0);
})().catch((e) => { console.log("ERROR", e.message); cleanup(); process.exit(1); });
