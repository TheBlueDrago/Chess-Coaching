// Classroom in a real (headless, muted, fake camera and mic) browser against a LOCAL server with the site open:
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/class-end-test.cjs http://localhost:8799
// The coach joins a lesson, ends the class, and is offered Write the practice plan.
const { spawn, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9700 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfts${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kill = () => { try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfts${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch (e) {} };
(async () => {
  let cookie = "";
  const A = async (pth, b) => { const r = await fetch(BASE + pth, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return r.json(); };
  const K = async (pth, b) => (await fetch(BASE + pth, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify(b) })).json();
  const endEmail = `end${Date.now()}@example.com`;
  await A("/api/signup", { name: "End Kid", email: endEmail, password: "password123", agree: true, age: 12 });
  const s = await A("/api/slots?len=30"), d = s.days.find((x) => x.times.length && !x.closed);
  const b = await A("/api/book", { studentName: "End Kid", studentAge: 12, parentName: "End Parent", parentPhone: "555-111-9999", level: "Beginner 1", len: 30, mode: "online", date: d.date, time: d.times[0], teacher: s.teachers && s.teachers[0] ? s.teachers[0].id : 0 });
  await K("/api/admin/booking", { id: b.id, action: "accept" });
  const bg = await A("/api/bots/game", { bot: "Knight", color: "w", result: "won", moves: "e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#" }), bgBad = await A("/api/bots/game", { bot: "Knight", color: "w", result: "won", moves: "e4 e5 Ke3 Ke6 Kf9" });
  ok(bg.ok && !bgBad.ok, "a finished bot game is kept, and a made-up one is refused");
  const myBg = await A("/api/bots/games");
  ok(myBg.games && myBg.games.length === 1 && myBg.games[0].bot === "Knight" && myBg.games[0].moves.endsWith("Qxf7#"), "the student can list their own bot games to replay");
  const tk = await K("/api/admin/class-token", { room: "b" + b.id });
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, S);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.confirm = () => true;" }, S);
  const js = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }, S)).result?.value;
  await send("Page.navigate", { url: `${BASE}/class.html?room=${tk.room}&t=${tk.t}&e=${tk.e}&mute=1` }, S); await sleep(3500);
  ok(await js(`!document.getElementById("joinBtn").disabled`), "the coach can join (camera and mic found)");
  await js(`document.getElementById("joinBtn").click()`); await sleep(3000);
  ok(await js(`!document.getElementById("room").hidden && !document.getElementById("endClass").hidden`), "in the class with an End class button");
  await sleep(800);
  ok(await js(`!document.getElementById("lessonPanel").hidden && document.getElementById("lessonInfo").textContent.includes("End Kid") && document.getElementById("lessonInfo").textContent.includes("Knight bot, as White")`), "the coach sees the lesson panel with the student and their bot games");
  ok((await js(`document.getElementById("roomTitle").textContent`)) === "30 minute lesson with End Kid", "the coach title names the student");
  await js(`document.getElementById("planIn").value = "Ten fork puzzles"; document.getElementById("planSave").click()`); await sleep(1200);
  ok((await js(`document.getElementById("planMsg").textContent`)).startsWith("Saved") && (await A("/api/bookings")).bookings.find((x) => x.id === b.id).plan === "Ten fork puzzles", "the coach saves the practice plan during class and the family sees it");
  await js(`document.getElementById("notesIn").value = "Rushes in time trouble"; document.getElementById("notesSave").click()`); await sleep(1200);
  ok((await js(`document.getElementById("notesMsg").textContent`)).startsWith("Saved") && !JSON.stringify(await A("/api/me")).includes("Rushes in time trouble"), "the coach saves private notes in class, and the family does not see them");
  await js(`const l = document.getElementById("bLib"); l.value = "o0"; l.dispatchEvent(new Event("change"))`); await sleep(400);
  ok(await js(`document.getElementById("bNote").value === "Italian Game" && [...document.querySelectorAll("#sharedBoard .sq")].find((x) => x._i === Chess.sq("c5")).textContent.trim() !== ""`), "the Positions menu loads the Italian Game on the board");
  await js(`window.prompt = () => "1. e4 e5 2. Nf3 Nc6 3. Bb5"; document.getElementById("bFen").click()`); await sleep(500);
  ok((await js(`document.getElementById("bMoves").textContent + "|" + document.getElementById("bFwd").disabled`)) === "|false", "a loaded game starts at move 1 with Forward ready");
  for (let i = 0; i < 5; i++) await js(`document.getElementById("bFwd").click()`);
  await js(`document.getElementById("bUndo").click()`); await sleep(200);
  ok((await js(`document.getElementById("bMoves").textContent`)) === "1. e4 e5 2. Nf3 Nc6", "Back steps one move back");
  await js(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))`); await sleep(400);
  ok((await js(`document.getElementById("bMoves").textContent`)) === "1. e4 e5 2. Nf3 Nc6 3. Bb5", "Set position takes the moves of a game");
  await js(`document.getElementById("endClass").click()`); await sleep(1500);
  const bAfter = (await A("/api/bookings")).bookings.find((x) => x.id === b.id), saved = bAfter.board;
  ok(bAfter.class_ended && !bAfter.joinable, "after the coach ends the class, the family is no longer told to join it");
  ok(saved && JSON.parse(saved).moves.join(" ") === "e4 e5 Nf3 Nc6 Bb5" && JSON.parse(saved).start.startsWith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w"), "ending the class keeps the board moves and where they start with the lesson");
  ok(await js(`document.getElementById("leftTitle").textContent === "Class ended" && ((document.getElementById("planAfter") || {}).href || "").endsWith("/admin.html?plan=${b.id}")`), "after ending, the coach is offered Write the practice plan");
  const hwHref = await js(`([...document.querySelectorAll("#left a")].find((x) => x.textContent === "Give homework") || {}).href || ""`);
  ok(hwHref.endsWith("/admin.html?hw=" + b.id), "after ending, the coach is offered Give homework");
  if (hwHref) { await js(`sessionStorage.setItem("rf-admin", ${JSON.stringify(KEY)}); location.href = ${JSON.stringify(hwHref)}`); await sleep(3500); const hwEm = await js(`document.getElementById("hwForm").elements.email.value + " @ " + location.search`), meEm = (await A("/api/me")).user; ok(hwEm.startsWith(meEm.email + " "), "Give homework opens the homework form filled in for the student: " + hwEm + " vs " + meEm.email); }
  { // the next lesson's panel offers the board from this one
    const s2 = await A("/api/slots?len=30"), d2 = s2.days.find((x) => x.times.length && !x.closed && x.date >= d.date && (x.date > d.date || x.times.some((t) => t > d.times[0])));
    const t2 = d2.date > d.date ? d2.times[0] : d2.times.find((t) => t > d.times[0]);
    const b2 = await A("/api/book", { studentName: "End Kid", studentAge: 12, parentName: "End Parent", parentPhone: "555-111-9999", level: "Beginner 1", len: 30, mode: "online", date: d2.date, time: t2, teacher: s2.teachers && s2.teachers[0] ? s2.teachers[0].id : undefined });
    await K("/api/admin/booking", { id: b2.id, action: "accept" });
    const tk2 = await K("/api/admin/class-token", { room: "b" + b2.id });
    await js(`location.href = "/admin.html?hw=${b.id}"`); await sleep(3500);
    ok((await js(`document.getElementById("hwForm").elements.due.value`)) === d2.date, "Give homework after a class sets the due date to the student's next lesson");
    const L = await (await fetch(`${BASE}/api/class/lesson?room=${tk2.room}&t=${tk2.t}&e=${tk2.e}`)).json();
    ok(L.lastBoard && JSON.parse(L.lastBoard.board).moves.join(" ") === "e4 e5 Nf3 Nc6 Bb5", "the next lesson's panel offers the board from last time");
    const nt = await A("/api/bookings/note", { id: b2.id, notes: "  Can we do endgames?  " }), ntOld = await A("/api/bookings/note", { id: b.id, notes: "late" });
    const mine = (await A("/api/bookings")).bookings.find((x) => x.id === b2.id);
    ok(nt.ok && mine.notes === "Can we do endgames?" && !ntOld.ok, "a family can leave a note for the coach on an upcoming lesson, not on a finished one");
    const L2 = await (await fetch(`${BASE}/api/class/lesson?room=${tk2.room}&t=${tk2.t}&e=${tk2.e}`)).json();
    ok(JSON.stringify(L2).includes("Can we do endgames?"), "the coach sees the family's note in the lesson panel");
  }
  { // homework with a due date: the student sees it
    const hw = await K("/api/admin/assign", { email: endEmail, title: "Due test", count: 3, kind: "all", due: "2030-01-15" }), badDue = await K("/api/admin/assign", { email: endEmail, title: "Bad due", count: 3, kind: "all", due: "soon" });
    const mine = (await A("/api/assignments")).assignments;
    ok(hw.total === 3 && mine.find((x) => x.title === "Due test").due === "2030-01-15" && mine.find((x) => x.title === "Bad due").due === null, "homework can have a due date, and a bad date is ignored");
  }
  console.log(fails ? `${fails} FAILED` : "CLASS END CHECKS PASSED");
  kill(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); kill(); process.exit(1); });
