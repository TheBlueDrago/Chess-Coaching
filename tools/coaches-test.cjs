// Two coaches against a running LOCAL server (wrangler dev, with TEACHER_START_PASSWORD=local-start-pass-123 in .dev.vars):
//   node tools/coaches-test.cjs http://localhost:8799
// Teacher password sign-in, each coach sees only their own classes, own times and days off,
// student + parent details on bookings (ages 6+), and master classes both coaches must agree on.
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", START = "local-start-pass-123";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { stdio: "ignore", cwd: __dirname + "/.." });
function client() {
  let cookie = "";
  return async (path, body) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { status: r.status, ...j };
  };
}
const WHO = { studentName: "Test Kid", studentAge: 9, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Beginner 2", len: 30, mode: "online" };
(async () => {
  const st = Date.now(), e1 = `own${st}@example.com`, e2 = `bro${st}@example.com`, S = client();
  db("DELETE FROM bookings; DELETE FROM teachers; DELETE FROM teacher_days_off; DELETE FROM master_classes; DELETE FROM master_rsvps");
  db(`INSERT INTO users (email, name, pass_hash, salt, created_at) VALUES ('${e1}', 'Vidish Narra', '!', '!', '2026-12-07'), ('${e2}', 'Vibhav Narra', '!', '!', '2026-12-07')`);
  db(`INSERT INTO teachers (user_id, name, title, active, created_at, age, owner, start_pw) SELECT id, 'Vidish Narra', 'ACM', 1, '2026-12-07', 11, 1, 1 FROM users WHERE email = '${e1}'`);
  db(`INSERT INTO teachers (user_id, name, title, active, created_at, age, owner, start_pw) SELECT id, 'Vibhav Narra', NULL, 1, '2026-12-07', 13, 0, 1 FROM users WHERE email = '${e2}'`);

  // sign-up: student's name and age, 6 and up
  ok((await S("/api/signup", { name: "Tiny", email: `tiny${st}@example.com`, password: "password123", agree: true, age: 5 })).status === 400, "a student under 6 can't sign up");
  ok((await S("/api/signup", { name: "No Age", email: `na${st}@example.com`, password: "password123", agree: true })).status === 400, "sign-up needs the student's age");
  ok((await S("/api/signup", { name: "Test Kid", email: `kid${st}@example.com`, password: "password123", agree: true, age: 9 })).ok, "a 9 year old signs up");
  ok((await S("/api/me")).user.age === 9, "the account keeps the student's age");

  // coaches page data
  const tl = (await client()("/api/teachers")).teachers;
  ok(tl.length === 2 && tl[0].name === "Vidish Narra" && tl[0].title === "" && tl[0].age === 11 && tl[1].name === "Vibhav Narra" && tl[1].title === "" && tl[1].age === 13, "coaches: Vidish (11) first, Vibhav (13); titles stay off the public list");
  const [V1, V2] = tl;

  // teacher sign-in with the starting password, then their own
  const A = client(), B = client();
  ok((await A("/api/teacher/login", { email: e1, password: "wrong" })).status === 401, "a wrong teacher password is refused");
  ok((await client()("/api/teacher/login", { email: `kid${st}@example.com`, password: START })).status === 401, "a student can't use the starting password");
  const l1 = await A("/api/teacher/login", { email: e1, password: START });
  ok(l1.ok && l1.startPw, "Vidish signs in with the starting password and is asked to change it");
  ok((await B("/api/teacher/login", { email: e2, password: START })).ok, "Vibhav signs in with the starting password");
  ok((await B("/api/admin/password", { password: "short" })).status === 400, "a short new password is refused");
  ok((await B("/api/admin/password", { password: START })).status === 400, "the starting password can't be kept as the new one");
  ok((await B("/api/admin/password", { password: "vibhav-own-pass" })).ok, "Vibhav picks his own password");
  ok((await client()("/api/teacher/login", { email: e2, password: START })).status === 401, "after that the starting password no longer works for Vibhav");
  ok((await client()("/api/teacher/login", { email: e2, password: "vibhav-own-pass" })).ok, "his own password works");
  ok((await client()("/api/login", { email: e2, password: "vibhav-own-pass" })).ok, "and the normal log in works too");
  const w2 = await B("/api/admin/whoami");
  ok(w2.teacher && w2.teacher.name === "Vibhav Narra" && !w2.boss && !w2.teacher.startPw, "Vibhav's dashboard knows him; he is not the owner");
  ok((await A("/api/admin/whoami")).boss === true, "Vidish is the owner");

  // own times
  ok((await B("/api/admin/availability", { days: [], hours: "10:00-12:00" })).status === 400, "at least one day is needed");
  ok((await B("/api/admin/availability", { days: [3], hours: "15:00-15:30" })).status === 400, "less than an hour is refused");
  ok((await B("/api/admin/availability", { days: [3], hours: "15:00-18:00" })).ok, "Vibhav teaches Wednesdays 3-6 PM");
  const s2 = await S("/api/slots?len=30&teacher=" + V2.id), s1 = await S("/api/slots?len=30&teacher=" + V1.id);
  ok(s2.days.length && s2.days.every((d) => new Date(d.date + "T00:00:00Z").getUTCDay() === 3), "Vibhav's calendar shows only Wednesdays");
  const wOpen = s2.days.find((d) => d.times.length);
  ok(wOpen && wOpen.times[0] === "15:00" && wOpen.times.every((t) => t >= "15:00" && t <= "17:30"), "between 3 and 6 PM");
  ok(s1.days.every((d) => [0, 6].includes(new Date(d.date + "T00:00:00Z").getUTCDay())), "Vidish keeps Saturdays and Sundays");

  // booking: coach choice and student + parent details
  const d1 = s1.days.find((d) => d.times.length);
  ok((await S("/api/book", { ...WHO, date: d1.date, time: d1.times[0] })).status === 400, "with two coaches, the booking must pick one");
  ok((await S("/api/book", { ...WHO, studentAge: 5, teacher: V1.id, date: d1.date, time: d1.times[0] })).status === 400, "a student under 6 can't book");
  ok((await S("/api/book", { ...WHO, parentPhone: "", teacher: V1.id, date: d1.date, time: d1.times[0] })).status === 400, "the parent's phone is required");
  ok((await S("/api/book", { ...WHO, parentName: "", teacher: V1.id, date: d1.date, time: d1.times[0] })).status === 400, "the parent's name is required");
  ok((await S("/api/book", { ...WHO, teacher: V2.id, date: d1.date, time: d1.times[0] })).status === 400, "Vibhav can't be booked on a day he doesn't teach");
  const b1 = await S("/api/book", { ...WHO, teacher: V1.id, date: d1.date, time: d1.times[0] });
  const b2 = await S("/api/book", { ...WHO, studentName: "Kid Two", teacher: V2.id, date: wOpen.date, time: "15:00" });
  ok(b1.ok && b2.ok, "one lesson with each coach");
  ok((await S("/api/book", { ...WHO, teacher: V1.id, date: d1.date, time: d1.times[d1.times.length - 1] })).status === 400, "each coach still teaches one class a day");

  // each coach sees and controls only their own
  const o1 = await A("/api/admin/overview"), o2 = await B("/api/admin/overview");
  ok(o1.bookings.length === 1 && o1.bookings[0].student_name === "Test Kid" && o1.bookings[0].parent_phone === "555-123-4567" && o1.bookings[0].student_age === 9, "Vidish sees his lesson with the student and parent details");
  ok(o2.bookings.length === 1 && o2.bookings[0].student_name === "Kid Two", "Vibhav sees only his own lesson");
  ok((await B("/api/admin/booking", { id: o1.bookings[0].id, action: "accept" })).status === 400, "Vibhav can't accept Vidish's lesson");
  ok((await B("/api/admin/booking", { id: o2.bookings[0].id, action: "accept" })).ok, "Vibhav accepts his own");
  ok((await B("/api/admin/plan", { email: `kid${st}@example.com`, plan: "master", months: 1 })).status === 403, "memberships are owner-only");
  ok((await A("/api/admin/plan", { email: `kid${st}@example.com`, plan: "master", months: 1 })).ok, "the owner sets a membership");

  // own days off
  const off = s2.days.find((d) => d.date !== wOpen.date && d.times.length);
  ok((await B("/api/admin/block", { date: off.date, on: true, reason: "School trip" })).ok, "Vibhav takes a day off");
  ok((await S("/api/slots?len=30&teacher=" + V2.id)).days.find((d) => d.date === off.date).closed, "nobody can book Vibhav that day");
  ok(!(await S("/api/slots?len=30&teacher=" + V1.id)).days.some((d) => d.date === off.date && d.closed), "Vidish's calendar is not affected");

  // profile links
  ok((await B("/api/admin/profile", { bio: "I love endgames.", links: [{ label: "Lichess", url: "javascript:alert(1)" }] })).status === 400, "only https links are allowed");
  ok((await B("/api/admin/profile", { bio: "I love endgames.", links: [{ label: "Lichess", url: "https://lichess.org/@/example" }] })).ok, "Vibhav edits his profile links");
  const tl2 = (await client()("/api/teachers")).teachers.find((t) => t.id === V2.id);
  ok(tl2.bio === "I love endgames." && tl2.links[0].label === "Lichess", "the coaches page shows his new links");

  // master classes: both coaches agree on the date
  const md = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  const mc = await A("/api/admin/masterclass", { title: "Endgame secrets", date: md, time: "16:00", len: 60 });
  ok(mc.ok && mc.planned === false, "Vidish suggests a master class date; it waits for Vibhav");
  ok(!(await S("/api/masterclasses")).classes.some((m) => m.id === mc.id), "Master members don't see it yet");
  const m2 = (await B("/api/admin/overview")).masters.find((m) => m.id === mc.id);
  ok(m2 && m2.status === "proposed" && m2.waitingFor.join() === "Vibhav Narra" && !m2.iAgreed, "Vibhav sees it waiting for him");
  const ag = await B("/api/admin/masterclass/agree", { id: mc.id });
  ok(ag.ok && ag.planned, "Vibhav agrees, so it is planned");
  ok((await S("/api/masterclasses")).classes.some((m) => m.id === mc.id && m.status === "planned"), "now Master members see it");
  const mc2 = await B("/api/admin/masterclass", { title: "Opening traps", date: md, time: "17:30", len: 60 });
  ok(mc2.planned === false, "Vibhav suggests another date");
  ok((await A("/api/admin/masterclass/cancel", { id: mc2.id })).ok && (await A("/api/admin/overview")).masters.find((m) => m.id === mc2.id).status === "canceled", "Vidish says no to it");

  // daily puzzle is the same for everyone
  const dp1 = await S("/api/daily"), dp2 = await A("/api/daily");
  ok(dp1.puzzle && dp1.puzzle.fen === dp2.puzzle.fen, "puzzle of the day is the same for everyone");

  db("DELETE FROM bookings; DELETE FROM teachers; DELETE FROM teacher_days_off; DELETE FROM master_classes");
  console.log(fails ? fails + " FAILED" : "COACH CHECKS PASSED");
  process.exit(0);
})().catch((e) => { console.log("ERROR", e.stack); process.exit(1); });
