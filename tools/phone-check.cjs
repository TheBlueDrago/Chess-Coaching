// Phone layout check in a real (headless, muted) browser at 390 px wide, against a LOCAL server:
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/phone-check.cjs http://localhost:8799 [outDir]
// Fails a page if it throws a script error, scrolls sideways or has a field, image or button with no label or name; with outDir it also saves a screenshot of each page.
const { spawn, execSync } = require("child_process");
const fs = require("fs");
const BASE = process.argv[2] || "http://localhost:8799", OUT = process.argv[3];
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9500 + Math.floor(Math.random() * 90);
const p = spawn(edge, ["--headless=new", "--mute-audio", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TEMP}/rfts${port}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = ["/", "/assessment", "/book", "/coaches", "/login", "/signup", "/reset", "/terms", "/courses", "/homework", "/puzzles", "/play", "/versus", "/account", "/admin", "/404-nothing-here", "/maintenance.html", "/__owner/vidishistuff", "/__teacher/teacherlogin"];
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const done = () => {
  try { p.kill(); execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*rfts${port}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch (e) {}
};
(async () => {
  let ver; for (let i = 0; i < 40; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  const ws = new WebSocket(ver.webSocketDebuggerUrl); let id = 0; const wait = {};
  let errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) wait[m.id](m.result || m); if (m.method === "Runtime.exceptionThrown") errs.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}, sessionId) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, S); await send("Runtime.enable", {}, S);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, S); // shows fade-in content in full-page shots
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, S);
  const js = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, S)).result?.value;
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const shoot = async (path, tag = "") => {
    errs = []; await send("Page.navigate", { url: BASE + path }, S); await sleep(1800);
    ok(!errs.length, `${tag}${path} runs without script errors${errs.length ? ": " + String(errs[0]).split(String.fromCharCode(10))[0] : ""}`);
    const r = await js(`(() => { const w = innerWidth, wide = [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > w + 1 && getComputedStyle(e).position !== "fixed" && !e.closest("[data-scroll-x], .table-wrap, pre"); }).slice(0, 3).map((e) => e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : "") + " " + Math.round(e.getBoundingClientRect().right)); return { sw: document.documentElement.scrollWidth, w, wide }; })()`);
    ok(r && r.sw <= r.w + 1, `${tag}${path} fits a phone (page ${r && r.sw}px${r && r.wide.length ? ", wide: " + r.wide.join(", ") : ""})`);
    const a11y = await js(`(() => { const bad = []; document.querySelectorAll("img:not([alt])").forEach((e) => bad.push("img " + e.src.split("/").pop())); document.querySelectorAll("input:not([type=hidden]), select, textarea").forEach((e) => { if (e.offsetParent && !e.labels?.length && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby") && !e.closest("label")) bad.push((e.id || e.name || e.tagName.toLowerCase()) + " has no label"); }); document.querySelectorAll("button, a[href]").forEach((e) => { if (e.offsetParent && !e.textContent.trim() && !e.getAttribute("aria-label") && !e.querySelector("img[alt]:not([alt=\\"\\"])")) bad.push(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "." + (e.className || "?")) + " has no name"); }); return bad.slice(0, 6); })()`);
    ok(!a11y.length, `${tag}${path} has labels and names${a11y.length ? ": " + a11y.join(", ") : ""}`);
    if (OUT) {
      const h = Math.min(4000, await js("document.documentElement.scrollHeight"));
      const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 390, height: h, scale: 1 } }, S);
      fs.writeFileSync(`${OUT}/${tag}${(path.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "home")}.png`, Buffer.from(shot.data, "base64"));
    }
  };
  for (const path of PAGES) await shoot(path);
  if (/localhost|127\.0\.0\.1/.test(BASE)) { // signed in (a throwaway LOCAL account only)
    await send("Page.navigate", { url: BASE + "/login" }, S); await sleep(1200);
    const em = "phone" + Date.now() + "@example.com";
    await js(`fetch("/api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Phone Check", email: "${em}", password: "password123", agree: true, age: 12 }) }).then((r) => r.status)`);
    for (const path of ["/account", "/book", "/puzzles", "/play", "/versus", "/courses", "/homework"]) await shoot(path, "in-");
  }
  console.log(fails ? `${fails} FAILED` : "PHONE CHECKS PASSED");
  done(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); done(); process.exit(1); });
