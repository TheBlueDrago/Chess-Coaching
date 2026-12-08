// Booking page in a real (headless, muted) browser against a LOCAL server with the site open:
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/book-ui-test.cjs http://localhost:8799
// Picks a coach, a day and a time, fills the student and parent details, and sends the request.
const { spawn, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", CC = __dirname + "/..";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9400 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfts${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { stdio: "ignore", cwd: CC });
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const st = Date.now(), c1 = `bu1${st}@example.com`, c2 = `bu2${st}@example.com`, kid = `buk${st}@example.com`;
const cleanup = () => {
  try { db(`DELETE FROM bookings WHERE user_id IN (SELECT id FROM users WHERE email = '${kid}'); DELETE FROM teachers WHERE user_id IN (SELECT id FROM users WHERE email IN ('${c1}','${c2}')); DELETE FROM users WHERE email IN ('${c1}','${c2}','${kid}')`); } catch (e) {}
  try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfts${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`); } catch (e) {}
};
(async () => {
  db(`INSERT INTO users (email, name, pass_hash, salt, created_at) VALUES ('${c1}','Coach One','!','','2026-01-01'),('${c2}','Coach Two','!','','2026-01-01')`);
  db(`INSERT INTO teachers (user_id, name, title, active, owner, start_pw, created_at) SELECT id, name, '', 1, 0, 0, '2026-01-01' FROM users WHERE email IN ('${c1}','${c2}')`);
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
  await go("/");
  await js(`fetch("/api/signup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Book Kid",age:9,email:"${kid}",password:"password123",agree:true})}).then(r=>r.status)`);
  await go("/book"); await sleep(800);
  ok((await js(`document.querySelectorAll("#coachPick [data-c]").length`)) >= 2, "the booking page shows the coaches to choose from");
  ok(/Choose your coach/.test(await js(`document.getElementById("days").textContent`)), "before a coach is picked it says to choose one");
  ok((await js(`document.getElementById("bookBtn").disabled`)) === true || !(await js(`document.querySelector("#times [data-t]")`)), "no time can be picked yet");
  await js(`[...document.querySelectorAll("#coachPick [data-c]")].find(b => b.textContent.includes("Coach Two")).click()`); await sleep(1500);
  ok(/Coach Two/.test(await js(`document.getElementById("sCoach").textContent`)), "picking a coach shows them in the summary");
  const days = await js(`document.querySelectorAll("#days [data-d]").length`);
  ok(days > 0, `the coach's open days show (${days})`);
  await js(`document.querySelector("#days [data-d]").click()`); await sleep(400);
  await js(`document.querySelector("#times [data-t]").click()`); await sleep(400);
  ok(!/Pick a time/.test(await js(`document.getElementById("sWhen").textContent`)), "picking a time fills in When");
  await js(`(()=>{const v=(i,x)=>{const e=document.getElementById(i);e.value=x;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));};v("sName","Book Kid");v("sAge","4");v("pName","Pat Parent");v("pPhone","555 123 4567");const l=document.getElementById("level");l.value=l.options[1].value;l.dispatchEvent(new Event("change",{bubbles:true}));})()`);
  await js(`document.getElementById("bookBtn").click()`); await sleep(1500);
  ok(/6/.test(await js(`document.getElementById("bookErr").textContent`)), "an age under 6 is refused: " + (await js(`document.getElementById("bookErr").textContent`)));
  await js(`(()=>{const e=document.getElementById("sAge");e.value="9";e.dispatchEvent(new Event("input",{bubbles:true}));})()`);
  await js(`document.getElementById("bookBtn").click()`); await sleep(2500);
  const r = await js(`fetch("/api/bookings").then(r=>r.json())`);
  const b = r && r.bookings && r.bookings[0];
  ok(b && b.status === "requested" && /Coach Two/.test(b.teacher || ""), "the request is sent to the chosen coach");
  const row = JSON.parse(execSync(`npx wrangler d1 execute royal-fork-coaching --local --json --command "SELECT student_name, student_age, parent_name, parent_phone FROM bookings WHERE user_id IN (SELECT id FROM users WHERE email = '${kid}')"`, { cwd: CC, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results[0] || {};
  ok(row.student_name === "Book Kid" && row.student_age === 9 && row.parent_name === "Pat Parent" && /555/.test(row.parent_phone || ""), "the student and parent details are saved with it");
  ws.close(); cleanup();
  console.log(fails ? fails + " FAILED" : "BOOKING PAGE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("ERROR", e.message); cleanup(); process.exit(1); });
