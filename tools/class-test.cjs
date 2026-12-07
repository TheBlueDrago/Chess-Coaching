// Classroom + homework test against a running LOCAL server (wrangler dev):
//   node tools/class-test.cjs http://localhost:8799 <adminKey>
// It needs a booking happening right now, so it adds one to the LOCAL database itself.
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client() {
  let cookie = "";
  const f = async (path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { status: r.status, ...j };
  };
  f.cookie = () => cookie;
  return f;
}
function sock(url, cookie) {
  const ws = new WebSocket(url, cookie ? { headers: { cookie } } : undefined), got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  return { ws, got, ready: new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }), send: (m) => ws.send(JSON.stringify(m)), last: (t) => [...got].reverse().find((m) => m.t === t) };
}
(async () => {
  const S = client(), email = `c${Date.now()}@example.com`, admin = (p, b) => client()(p, b, { "x-admin-key": KEY });
  await S("/api/signup", { name: "Class Kid", email, password: "password123", agree: true });
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const P = Object.fromEntries(now.map((x) => [x.type, x.value])), date = `${P.year}-${P.month}-${P.day}`, time = `${P.hour}:${P.minute}`;
  execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "INSERT INTO bookings (user_id, date, time, len, mode, kind, price_cents, status, level, created_at) SELECT id, '${date}', '${time}', 30, 'online', 'single', 1500, 'paid', 'Intermediate 2', '2026-12-07' FROM users WHERE email = '${email}'"`, { stdio: "ignore", cwd: __dirname + "/.." });
  const bk = (await S("/api/bookings")).bookings.find((b) => b.date === date && b.time === time);
  ok(bk && bk.joinable && bk.room, "a paid lesson happening now shows Join class");
  const room = bk.room;
  ok((await client()("/api/class/info?room=" + room)).status === 401, "logged-out people can't open the class");
  const other = client(); await other("/api/signup", { name: "Other Kid", email: "o" + email, password: "password123", agree: true });
  ok((await other("/api/class/info?room=" + room)).status === 403, "another student can't open someone else's lesson");
  ok((await S("/api/class/info?room=" + room)).role === "student", "the student can open their class");
  const tk = await admin("/api/admin/class-token", { room }); ok(tk.t && tk.e, "coach gets a signed class link");
  const ci = await client()(`/api/class/info?room=${room}&t=${tk.t}&e=${tk.e}`); ok(ci.role === "coach", "the coach link opens the class");
  ok((await client()(`/api/class/info?room=${room}&t=bad&e=${tk.e}`)).status === 401, "a fake coach link is refused");
  const ice = await S("/api/class/ice?room=" + room); ok(Array.isArray(ice.iceServers) && ice.iceServers.length >= 1, "video connection servers are listed");

  const wsBase = BASE.replace(/^http/, "ws") + "/api/class/ws?room=" + room;
  ok((await S("/api/class/status?room=" + room)).live === false, "before the coach starts, the class is not live");
  const early = new WebSocket(wsBase, { headers: { cookie: S.cookie() } }); const earlyRes = await new Promise((r) => { early.onopen = () => r("open"); early.onerror = () => r("refused"); });
  ok(earlyRes === "refused", "students can't get in before the coach starts the class");
  const C = sock(`${wsBase}&t=${tk.t}&e=${tk.e}`); await C.ready; await sleep(400);
  ok((await S("/api/class/status?room=" + room)).live === true, "the class is live once the coach is in");
  ok(C.last("welcome") && C.last("welcome").you.role === "coach", "coach joins the call");
  const St = sock(wsBase, S.cookie()); await St.ready; await sleep(500);
  const w = St.last("welcome"); ok(w && w.you.role === "student" && w.peers.length === 1, "student joins and sees the coach");
  ok(C.last("join") && C.last("join").peer.name === "Class Kid", "coach sees the student join");
  St.send({ t: "signal", to: w.peers[0].id, data: { sdp: { type: "offer", sdp: "x" } } }); await sleep(300);
  ok(C.last("signal") && C.last("signal").data.sdp.type === "offer", "video call setup reaches the coach");
  C.send({ t: "board", fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", last: ["e2", "e4"], note: "The center" }); await sleep(300);
  ok(St.last("board") && St.last("board").board.note === "The center", "the student sees the coach's board");
  St.send({ t: "board", fen: "8/8/8/8/8/8/8/8 w - - 0 1" }); await sleep(300);
  ok(!C.last("board"), "students can't move the shared board");
  C.send({ t: "ask", to: w.you.id, what: "cam" }); await sleep(300);
  ok(St.last("ask") && St.last("ask").what === "cam", "the coach's camera request pops up for the student");
  C.send({ t: "mute", to: "all" }); await sleep(300); ok(!!St.last("muted"), "coach can mute everyone");
  St.send({ t: "state", mic: false, cam: false, hand: true }); await sleep(300);
  ok(C.last("state") && C.last("state").hand === true, "the coach sees a raised hand");
  St.send({ t: "chat", text: "Hello coach" }); await sleep(300);
  ok(C.last("chat") && C.last("chat").line.text === "Hello coach", "chat works");
  const pz = await client()(`/api/class/puzzles?room=${room}&t=${tk.t}&e=${tk.e}&count=3&rating=1000`);
  ok(pz.items && pz.items.length === 3, "coach picks 3 quiz puzzles");
  C.send({ t: "quiz-start", title: "Test quiz", items: pz.items }); await sleep(400);
  const q = St.last("quiz"); ok(q && q.quiz.items.length === 3 && !q.quiz.scores, "student gets the quiz (without the others' scores)");
  St.send({ t: "quiz-answer", quiz: q.quiz.id, i: 0, ok: true }); St.send({ t: "quiz-answer", quiz: q.quiz.id, i: 0, ok: true }); St.send({ t: "quiz-answer", quiz: q.quiz.id, i: 1, ok: false }); await sleep(500);
  const sc = C.last("quiz-scores"); const mine = sc && Object.values(sc.scores)[0];
  ok(mine && mine.score === 1 && mine.done === 2, "coach sees the live score, and a puzzle can't be answered twice");
  C.send({ t: "quiz-end" }); await sleep(600);
  const saved = await S("/api/assignments"); ok(saved.quizzes.some((x) => x.title === "Test quiz" && x.score === 1 && x.total === 3), "the quiz score is kept on the student's dashboard");
  C.send({ t: "camoff", to: w.you.id }); await sleep(300); ok(!!St.last("camoff"), "coach can turn off a student's video");
  St.send({ t: "draw", pts: [[0.1, 0.1], [0.5, 0.5]], c: "#e0614e" }); await sleep(300); ok(!C.last("draw"), "students can't draw unless the coach allows it");
  C.send({ t: "draw-who", who: "all" }); await sleep(200); St.send({ t: "draw", pts: [[0.1, 0.1], [0.5, 0.5]], c: "#e0614e" }); await sleep(300);
  ok(C.last("draw") && St.last("draw-who").who === "all", "after the coach allows everyone, the student's drawing reaches the coach");
  St.send({ t: "rename", name: "Kiddo" }); await sleep(300); ok(C.last("rename") && C.last("rename").name === "Kiddo", "students can change their name");
  C.send({ t: "names", locked: true }); await sleep(200); St.send({ t: "rename", name: "Nope" }); await sleep(300);
  ok(C.last("rename").name === "Kiddo" && St.last("names").refused, "the coach can stop name changes");
  C.send({ t: "rename", to: w.you.id, name: "Sam" }); await sleep(300); ok(St.last("rename") && St.last("rename").name === "Sam", "the coach can rename a student");
  C.send({ t: "remove", to: w.you.id }); await sleep(500);
  ok(St.ws.readyState >= 2 && !!St.last("removed"), "the coach can remove a student");
  const back = new WebSocket(wsBase, { headers: { cookie: S.cookie() } }); const backRes = await new Promise((r) => { back.onopen = () => r("open"); back.onerror = () => r("refused"); });
  ok(backRes === "refused" && (await S("/api/class/status?room=" + room)).removed === true, "a removed student can't come back");
  C.send({ t: "end" }); await sleep(500);
  ok((await S("/api/class/status?room=" + room)).live === false, "ending the class closes it");
  try { C.ws.close(); } catch (e) {}

  // homework
  const as = await admin("/api/admin/assign", { email, title: "Forks practice", count: 3, rating: 900, note: "Take your time" });
  ok(as.ok && as.total === 3, "coach sends 3 homework puzzles");
  const list = await S("/api/assignments"); const h = list.assignments.find((x) => x.id === as.id);
  ok(h && !h.done && h.answered === 0, "the student sees the homework");
  const hw = await S("/api/assignment/" + as.id); ok(hw.items.length === 3 && hw.items[0].fen, "homework puzzles load");
  await S("/api/assignment/" + as.id, { i: 0, ok: true });
  ok((await S("/api/assignment/" + as.id, { i: 0, ok: false })).ok === false, "a homework puzzle counts once");
  ok(Object.keys((await S("/api/assignment/" + as.id)).progress).length === 1, "homework progress is saved after a refresh");
  await S("/api/assignment/" + as.id, { i: 1, ok: true }); const fin = await S("/api/assignment/" + as.id, { i: 2, ok: false });
  ok(fin.done && fin.score === 2, "homework finished: 2 of 3");
  const ov = await admin("/api/admin/overview"); ok(ov.homework.some((x) => x.id === as.id && x.done && x.score === 2) && ov.quizzes.some((x) => x.title === "Test quiz"), "the coach sees homework and quiz scores");
  ok((await other("/api/assignment/" + as.id)).status === 404, "students can't open each other's homework");
  console.log(fails ? fails + " FAILED" : "CLASS CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.log("ERROR", e.message); process.exit(1); });
