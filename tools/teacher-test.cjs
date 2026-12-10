// Teacher accounts and timed class quizzes, against a running LOCAL server (wrangler dev):
//   node tools/teacher-test.cjs http://localhost:8799
// It adds a teacher to the LOCAL database and removes it again at the end.
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { stdio: "ignore", cwd: __dirname + "/.." });
function client() {
  let cookie = "";
  const f = async (path, body) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: body ? JSON.stringify(body) : undefined });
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
  const stamp = Date.now(), T = client(), S = client();
  await T("/api/signup", { name: "Teacher Account", email: `t${stamp}@example.com`, password: "password123", agree: true, age: 10 });
  await S("/api/signup", { name: "Pupil", email: `p${stamp}@example.com`, password: "password123", agree: true, age: 10 });
  ok((await S("/api/admin/overview")).status === 401, "a student account can't open the coach dashboard");
  ok((await T("/api/admin/overview")).status === 401, "an account is not a teacher until it is added as one");
  db(`DELETE FROM teachers; INSERT INTO teachers (user_id, name, title, active, created_at, owner) SELECT id, 'Vidish Narra', 'ACM', 1, '2026-12-07', 1 FROM users WHERE email = 't${stamp}@example.com'`);
  const me = await T("/api/me");
  ok(me.teacher && me.teacher.name === "Vidish Narra" && me.teacher.title === "ACM", "the teacher account is marked as a teacher");
  ok(!(await S("/api/me")).teacher, "a student is not");
  ok((await T("/api/admin/overview")).status === 200, "the teacher account opens the coach dashboard without the coach key");
  ok((await T("/api/admin/whoami")).teacher.name === "Vidish Narra", "the dashboard knows who the teacher is");
  const tl = await client()("/api/teachers");
  ok(tl.teachers && tl.teachers.length === 1 && tl.teachers[0].name === "Vidish Narra" && tl.teachers[0].title === "", "students see the teacher list: Vidish Narra, with no title");

  // booking picks the teacher (the only one is picked for you)
  const sl = await S("/api/slots?len=30"), day = sl.days && sl.days.find((d) => !d.closed && d.times.length);
  if (day) {
    const b = await S("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", len: 30, mode: "online", date: day.date, time: day.times[0], level: "Beginner 2" });
    ok(b.ok, "a lesson books with the teacher");
    const mine = (await S("/api/bookings")).bookings.find((x) => x.date === day.date);
    ok(mine && mine.teacher === "Vidish Narra" && mine.teacher_title === undefined, "the student's lesson shows the teacher");
    await S("/api/bookings/cancel", { id: mine.id });
  } else ok(false, "no open day to book");

  // the teacher runs a class without the coach key; a timed quiz ends by itself
  const P = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const date = `${P.year}-${P.month}-${P.day}`, time = `${P.hour}:${P.minute}`;
  db(`INSERT INTO bookings (user_id, date, time, len, mode, kind, price_cents, status, level, created_at) SELECT id, '${date}', '${time}', 30, 'online', 'single', 1500, 'paid', 'Beginner 2', '2026-12-07' FROM users WHERE email = 'p${stamp}@example.com'`);
  const bk = (await S("/api/bookings")).bookings.find((b) => b.date === date && b.time === time), room = bk.room;
  ok((await T("/api/class/info?room=" + room)).role === "coach", "the teacher opens the class as the coach");
  const wsBase = BASE.replace(/^http/, "ws") + "/api/class/ws?room=" + room;
  const C = sock(wsBase, T.cookie()); await C.ready; await sleep(400);
  ok(C.last("welcome") && C.last("welcome").you.role === "coach" && C.last("welcome").you.name === "Vidish Narra", "the teacher joins the call as the host, by name");
  const St = sock(wsBase, S.cookie()); await St.ready; await sleep(400);
  ok(St.last("welcome") && St.last("welcome").you.role === "student", "the student joins as a student");
  const item = { fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", task: "White to move. Checkmate in one.", answers: ["a1a8"], line: ["a1a8"], mate: 1 };
  C.send({ t: "quiz-start", title: "Timed", items: [item, item], secs: 3 }); await sleep(500);
  const q = St.last("quiz") && St.last("quiz").quiz;
  ok(q && q.open && q.secs === 3 && q.left > 1000 && q.left <= 3000, "the student gets the quiz with the time left (" + (q && q.left) + " ms)");
  St.send({ t: "quiz-answer", quiz: q.id, i: 0, ok: true }); await sleep(400);
  ok(St.last("quiz-mine") && St.last("quiz-mine").mine.score === 1, "an answer in time counts");
  await sleep(4500);
  const after = St.got.filter((m) => m.t === "quiz").pop();
  ok(after && after.quiz && after.quiz.open === false && after.timeUp, "when time is up, the quiz ends by itself");
  St.send({ t: "quiz-answer", quiz: q.id, i: 1, ok: true }); await sleep(400);
  ok(St.last("quiz-mine").mine.score === 1, "answers after the time is up don't count");

  // two teachers: the student must choose
  db(`INSERT INTO teachers (user_id, name, title, active, created_at) SELECT id, 'Second Teacher', '', 1, '2026-12-07' FROM users WHERE email = 'p${stamp}@example.com'`);
  const day2 = (await S("/api/slots?len=30")).days.find((d) => !d.closed && d.times.length);
  if (day2) ok((await S("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", len: 30, mode: "online", date: day2.date, time: day2.times[0], level: "Beginner 2" })).status === 400, "with two teachers, a booking must name one");
  try { C.ws.close(); St.ws.close(); } catch (e) {}
  db("DELETE FROM teachers");
  console.log(fails ? fails + " FAILED" : "TEACHER CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.log("ERROR", e.message); try { db("DELETE FROM teachers"); } catch (x) {} process.exit(1); });
