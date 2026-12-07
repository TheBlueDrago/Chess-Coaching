// Real video check: two browser windows (coach + student) with fake cameras join one class on a LOCAL
// server and each must receive the other's video. Muted, headless, and Edge is closed at the end.
//   node tools/video-test.cjs http://localhost:8799 <student email> <room> "<coach link query>" <out.png>
const { spawn, execSync } = require("child_process");
const [BASE, EMAIL, ROOM, COACHQ, OUT] = process.argv.slice(2);
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9400 + Math.floor(Math.random() * 400);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfcdp${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  async function tab(w = 1366, h = 860) { // its own cookie jar, like a different person
    const { browserContextId } = await send("Target.createBrowserContext");
    await send("Browser.grantPermissions", { origin: BASE, browserContextId, permissions: ["videoCapture", "audioCapture"] });
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }, sessionId);
    // a drawn, moving fake camera and a silent fake microphone, so the test never uses the real devices
    await send("Page.enable", {}, sessionId);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      const fake = async (c) => {
        const out = new MediaStream();
        if (c && c.video) { const cv = document.createElement("canvas"); cv.width = 640; cv.height = 480; const x = cv.getContext("2d"); let n = 0;
          setInterval(() => { x.fillStyle = "#24603a"; x.fillRect(0, 0, 640, 480); x.fillStyle = "#fff"; x.font = "48px sans-serif"; x.fillText("fake camera " + (n++), 60, 240); }, 100);
          out.addTrack(cv.captureStream(10).getVideoTracks()[0]); }
        if (c && c.audio) { const ac = new AudioContext(), d = ac.createMediaStreamDestination(), g = ac.createGain(); g.gain.value = 0; const o = ac.createOscillator(); o.connect(g); g.connect(d); o.start(); out.addTrack(d.stream.getAudioTracks()[0]); }
        return out;
      };
      navigator.mediaDevices.getUserMedia = fake;
    })();` }, sessionId);
    return { front: () => send("Page.bringToFront", {}, sessionId), go: (url) => send("Page.navigate", { url }, sessionId), js: async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId)).result?.value, shot: (o) => send("Page.captureScreenshot", { format: "png" }, sessionId).then((r) => require("fs").writeFileSync(o, Buffer.from(r.data, "base64"))) };
  }
  const coach = await tab(), kid = process.env.KIDW ? await tab(+process.env.KIDW, 844) : await tab();
  await coach.go(`${BASE}/class.html?room=${ROOM}&${COACHQ}`); await sleep(2500);
  await coach.front(); await coach.js(`document.getElementById("joinBtn").click()`); await sleep(2000);
  await kid.go(`${BASE}/login.html`); await sleep(1500);
  await kid.js(`fetch("/api/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:${JSON.stringify(EMAIL)},password:"password123"})}).then(r=>r.status)`);
  await kid.go(`${BASE}/class.html?room=${ROOM}`); await sleep(2500);
  await kid.front(); await kid.js(`document.getElementById("joinBtn").click()`);
  let cv = 0, kv = 0;
  for (let i = 0; i < 20 && !(cv && kv); i++) {
    await sleep(1000);
    const q = `[...document.querySelectorAll(".cl-tile:not(.self) video")].map(v=>v.videoWidth).reduce((a,b)=>Math.max(a,b),0)`;
    cv = await coach.js(q); kv = await kid.js(q);
  }
  ok(cv > 0, "the coach sees the student's video (" + cv + "px wide)");
  ok(kv > 0, "the student sees the coach's video (" + kv + "px wide)");
  const audio = await kid.js(`[...document.querySelectorAll(".cl-tile:not(.self) video")].some(v=>v.srcObject&&v.srcObject.getAudioTracks().length>0)`);
  ok(audio, "the student receives the coach's sound");
  await coach.js(`document.querySelector("[data-camoff]") && document.querySelector("[data-camoff]").click()`); await sleep(1500);
  ok((await kid.js(`document.getElementById("cam").classList.contains("off")`)) === true, "the coach's Stop video turns the student's camera off");
  await coach.js(`document.querySelector('[data-ask="cam"]') && document.querySelector('[data-ask="cam"]').click()`); await sleep(1200);
  ok((await kid.js(`!document.getElementById("askModal").hidden`)) === true, "the camera request pops up on the student's screen");
  await kid.js(`document.getElementById("askYes").click()`); await sleep(1500);
  ok((await kid.js(`document.getElementById("cam").classList.contains("off")`)) === false, "the student says yes and the camera is back on");
  await sleep(1500);
  if (OUT) { await coach.shot(OUT); await kid.shot(OUT.replace(/\.png$/, "-student.png")); }
  console.log(fails ? fails + " FAILED" : "VIDEO CHECKS PASSED");
  ws.close(); p.kill();
  try { execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfcdp${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`); } catch (e) {}
  process.exit(0);
})().catch((e) => { console.log("ERROR", e.message); p.kill(); process.exit(1); });
