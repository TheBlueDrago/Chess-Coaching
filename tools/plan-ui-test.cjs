// Practice plan in a real (headless, muted) browser at phone width, against a LOCAL server with the site open:
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/plan-ui-test.cjs http://localhost:8799
// A family books, the coach accepts, writes the plan with a quick line, marks the lesson done, and the family sees the plan.
const { spawn, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9800 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfts${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const done = () => { try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfts${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch (e) {} };
const K = async (path, b) => (await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify(b) })).json();
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, S);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, S);
  const js = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }, S)).result?.value;
  const go = async (u) => { await send("Page.navigate", { url: BASE + u }, S); await sleep(2000); };
  // the family signs up and books
  await go("/login");
  await js(`fetch("/api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Plan Ui", email: "planui${Date.now()}@example.com", password: "password123", agree: true, age: 12 }) }).then((r) => r.status)`);
  const slots = await js(`fetch("/api/slots?len=30").then((r) => r.json())`), day = slots.days.find((d) => d.times.length && !d.closed);
  const bk = await js(`fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ studentName: "Plan Ui", studentAge: 12, parentName: "Pat Ui", parentPhone: "555-444-1212", level: "Beginner 3", len: 30, mode: "online", date: "${day.date}", time: "${day.times[0]}", teacher: ${slots.teachers && slots.teachers[0] ? slots.teachers[0].id : 0} }) }).then((r) => r.json())`);
  ok(bk && bk.ok, "the family books a lesson");
  await K("/api/admin/booking", { id: bk.id, action: "accept" });
  // the coach writes the plan
  await go("/admin"); await js(`sessionStorage.setItem("rf-admin", "${KEY}")`); await go("/admin");
  await js(`document.querySelector('#bkTable [data-plan="${bk.id}"]').click()`); await sleep(300);
  ok(await js(`!!document.querySelector(".plan-row textarea")`), "Write plan opens the plan box");
  await js(`document.querySelectorAll(".plan-chips .chip")[0].click(); document.querySelectorAll(".plan-chips .chip")[1].click()`);
  const typed = await js(`document.querySelector(".plan-row textarea").value`);
  ok(typed.split("\n").length === 2, "two quick lines are added, one per line");
  await js(`document.querySelector(".plan-row .plan-save").click()`); await sleep(1500);
  ok(await js(`document.querySelector('[data-plan="${bk.id}"]').textContent === "Edit plan"`), "after saving, the button reads Edit plan");
  await js(`document.querySelector('#bkTable [data-act="done"][data-id="${bk.id}"]').click()`); await sleep(2000);
  ok(await js(`!!document.querySelector(".plan-row textarea") && document.activeElement.tagName === "TEXTAREA"`), "marking it done opens the plan box");
  // the family sees it
  await go("/account"); await sleep(800);
  const top = await js(`(document.querySelector("#nextLesson .now-plan") || {}).innerText || ""`);
  ok(top.includes(typed.split("\n")[0]), "the plan is at the top of the family's account");
  ok(((await js(`(document.querySelector("#bkList .bk-plan") || {}).innerText || ""`)) || "").includes(typed.split("\n")[1]), "and under the lesson in Past lessons");
  console.log(fails ? `${fails} FAILED` : "PLAN PAGE CHECKS PASSED");
  done(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); done(); process.exit(1); });
