// Course lessons in a real (headless, muted) browser against a LOCAL server: video, quiz, practice, saving.
//   node tools/course-test.cjs http://localhost:8799 [adminKey] [out-folder]
const { spawn, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123", OUT = process.argv[4];
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9700 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfct${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
function cleanup() { try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfct${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`); } catch (e) {} }
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId); await send("Runtime.enable", {}, sessionId);
  const errors = []; ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text); });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  const js = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId)).result?.value;
  const go = async (path) => { await send("Page.navigate", { url: BASE + path }, sessionId); await sleep(2200); };
  const shot = async (name) => { if (!OUT) return; const s = await send("Page.captureScreenshot", { format: "png" }, sessionId); require("fs").writeFileSync(`${OUT}/${name}.png`, Buffer.from(s.data, "base64")); };
  const email = `course${Date.now()}@example.com`;
  await go("/login");
  await js(`fetch("/api/signup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Course Kid",email:${JSON.stringify(email)},password:"password123",agree:true,age:10})}).then(r=>r.status)`);
  await js(`fetch("/api/admin/plan",{method:"POST",headers:{"content-type":"application/json","x-admin-key":${JSON.stringify(KEY)}},body:JSON.stringify({email:${JSON.stringify(email)},plan:"master",months:1})}).then(r=>r.status)`);

  // the course list says every lesson has a video and a quiz
  await go("/courses?mute");
  ok(await js(`document.body.innerText.includes("A video and a quiz in every lesson")`), "course list: a video and a quiz in every lesson");

  // lesson 1 opens on the video step
  await go("/courses?c=tactics&mute");
  ok(await js(`!!document.querySelector(".lsteps [data-step=video].on") && !!document.querySelector(".lv-player:not([hidden]) .lv-board .sq")`), "a lesson opens on its video, with the board");
  const total = await js(`+document.querySelector(".lv-time").textContent.split("/")[1]`);
  ok(total >= 5, "the video has " + total + " scenes");
  await shot("video");
  await js(`document.querySelector(".lv-big").click()`); await sleep(400);
  ok(await js(`document.querySelector(".lv-play").textContent === "Pause"`), "Play starts the video");
  await sleep(3500);
  const at = await js(`+document.querySelector(".lv-time").textContent.split("/")[0]`);
  ok(at >= 2, "the video moves on by itself (scene " + at + ")");
  await js(`document.querySelector(".lv-play").click()`); await sleep(300);
  ok(await js(`document.querySelector(".lv-play").textContent === "Play"`), "Pause stops it");
  // jump to the last scene, play to the end: the video counts as watched
  await js(`(() => { const t = document.querySelector(".lv-track"), r = t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent("click", { clientX: r.right - 2, bubbles: true })); })()`);
  await js(`document.querySelector(".lv-play").click()`); await sleep(4500);
  ok(await js(`document.querySelector(".lv-play").textContent === "Replay"`), "the video ends with Replay");
  ok(await js(`!!document.querySelector(".lsteps [data-step=video].ok")`), "watching to the end ticks the video step");

  // the quiz: idea questions plus a find-the-move question
  await js(`document.querySelector('.step-btns [data-step="quiz"]').click()`); await sleep(600);
  const qn = await js(`+document.querySelector(".side-meta").textContent.match(/of (\\d+)/)[1]`);
  ok(qn >= 3, "the quiz has " + qn + " questions");
  let boardQ = false;
  for (let i = 0; i < qn; i++) {
    boardQ = boardQ || (await js(`document.querySelector(".side-meta").textContent.includes("on the board")`));
    await js(`document.querySelector(".lq-c").click()`); await sleep(200);
    if (i === 0) ok(await js(`!!document.querySelector(".lq-c.ok") && !document.getElementById("lqNext").hidden`), "answering shows the right answer and Next");
    if (i === 0) await shot("quiz");
    await js(`document.getElementById("lqNext").click()`); await sleep(300);
  }
  ok(boardQ, "the quiz has a find-the-move question on the board");
  ok(await js(`!!document.querySelector(".lq-score b")`), "the quiz ends with a score: " + (await js(`document.querySelector(".lq-score b") && document.querySelector(".lq-score b").textContent`)));
  await shot("score");

  // practice: the puzzle board
  await js(`document.querySelector('.step-btns [data-step="practice"]').click()`); await sleep(500);
  ok(await js(`!!document.getElementById("lTask") && document.querySelectorAll("#lessonBoard .sq").length === 64`), "Practice shows the puzzle on the board");

  // saved with the account: a new browser profile would load it from the server
  await sleep(1200);
  const sv = await js(`fetch("/api/progress?course=tactics").then(r=>r.json())`);
  ok(sv.data && sv.data.steps && sv.data.steps["0"] && sv.data.steps["0"].v === 1 && sv.data.steps["0"].qn === qn, "video and quiz progress are saved on the server");
  await js(`localStorage.clear()`); await go("/courses?c=tactics&mute");
  ok(await js(`!!document.querySelector(".lsteps [data-step=practice].on")`), "after clearing the browser, the lesson reopens on the next unfinished step");

  // an opening lesson: the video plays the moves, the quiz asks for the next move in the line
  await js(`localStorage.setItem("rf-course-openings", "1")`); await go("/courses?c=openings&mute");
  ok(await js(`document.querySelector("#cTitle").textContent.includes("Openings") && !!document.querySelector(".lv-player")`), "opening lessons have a video too");
  await js(`document.querySelector('.lsteps [data-step="quiz"]').click()`); await sleep(500);
  ok(await js(`document.querySelectorAll(".lq-c").length >= 2`), "opening lessons have a quiz");

  // the coach's own video replaces the board video
  const lv = await js(`fetch("/api/admin/lesson-video",{method:"POST",headers:{"content-type":"application/json","x-admin-key":${JSON.stringify(KEY)}},body:JSON.stringify({course:"endgames",lesson:0,url:"https://youtu.be/dQw4w9WgXcQ"})}).then(r=>r.json())`);
  ok(lv.yt === "dQw4w9WgXcQ", "the coach can add a YouTube video to a lesson");
  const bad = await js(`fetch("/api/admin/lesson-video",{method:"POST",headers:{"content-type":"application/json","x-admin-key":${JSON.stringify(KEY)}},body:JSON.stringify({course:"endgames",lesson:0,url:"https://evil.example/x"})}).then(r=>r.status)`);
  ok(bad === 400, "links that are not YouTube are refused");
  await go("/courses?c=endgames&mute");
  ok(await js(`!!document.querySelector(".lv-yt iframe") && document.querySelector(".lv-yt iframe").src.includes("youtube-nocookie.com/embed/dQw4w9WgXcQ")`), "the lesson plays the coach's video");
  await js(`document.querySelector('[data-lv="board"]').click()`); await sleep(200);
  ok(await js(`!document.querySelector(".lv-player").hidden`), "students can switch to the board video");
  await js(`fetch("/api/admin/lesson-video",{method:"POST",headers:{"content-type":"application/json","x-admin-key":${JSON.stringify(KEY)}},body:JSON.stringify({course:"endgames",lesson:0,url:""})}).then(r=>r.status)`);

  // every lesson of every course builds a video and a quiz without errors
  const all = await js(`(async () => { const out = []; for (const c of ["tactics", "openings", "endgames"]) { const r = await (await fetch("/api/course/" + c)).json(); r.course.lessons.forEach((L, i) => { try { out.push([c, i, lvScenes(L).length, (L.quiz || []).length]); } catch (e) { out.push([c, i, -1, e.message]); } }); } return out; })()`);
  ok(all.length >= 30 && all.every((x) => x[2] >= 3 && x[3] >= 1), "all " + all.length + " lessons have a video and idea questions" + (all.filter((x) => !(x[2] >= 3 && x[3] >= 1)).map((x) => " " + x.join(":")).join("")));
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? fails + " FAILED" : "COURSE CHECKS PASSED");
  ws.close(); cleanup(); process.exit(0);
})().catch((e) => { console.log("ERROR", e.message); cleanup(); process.exit(1); });
