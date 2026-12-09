// Practice plans against a LOCAL server with the site open (npx wrangler dev --port 8799 --var MAINTENANCE:0):
//   node tools/plan-test.cjs   The next lesson of the same student shows the plan from the last one.
const BASE = process.argv[2] || "http://localhost:8799", KEY = "local-test-key-123";
let cookie = "";
const A = async (p, b) => { const r = await fetch(BASE + p, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return r.json(); };
const K = async (p, b) => (await fetch(BASE + p, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: b ? JSON.stringify(b) : undefined })).json();
(async () => {
  await A("/api/signup", { name: "Last Plan", email: `lp${Date.now()}@example.com`, password: "password123", agree: true, age: 12 });
  const s = await A("/api/slots?len=30"); const days = s.days.filter((d) => d.times.length && !d.closed);
  const who = { studentName: "Lp Kid", studentAge: 12, parentName: "Lp Parent", parentPhone: "555-333-4444", level: "Beginner 2", len: 30, mode: "online", teacher: s.teachers && s.teachers[0] ? s.teachers[0].id : 0 };
  const b1 = await A("/api/book", { ...who, date: days[0].date, time: days[0].times[0] }), b2 = await A("/api/book", { ...who, date: days[1].date, time: days[1].times[0] });
  await K("/api/admin/booking", { id: b1.id, action: "accept" }); await K("/api/admin/booking", { id: b1.id, action: "plan", plan: "Practice back rank mates." });
  const ov = await K("/api/admin/overview"); const x2 = ov.bookings.find((b) => b.id === b2.id), x1 = ov.bookings.find((b) => b.id === b1.id);
  const pass = !!(x2 && x2.last_plan === "Practice back rank mates." && x1 && !x1.last_plan);
  console.log(x2 && x2.last_plan === "Practice back rank mates." && x1 && !x1.last_plan ? "PASS the next lesson shows the last plan, the first one has none" : "FAIL " + JSON.stringify([x1 && x1.last_plan, x2 && x2.last_plan]));
  // the coach's student panel: lessons with plans and the student's numbers
  const sd = await K("/api/admin/student?id=" + x1.user_id);
  const stuOk = !!(sd.student && sd.student.name === "Last Plan" && sd.lessons.some((l) => l.plan === "Practice back rank mates.") && sd.lessons.length === 2 && sd.games && "played" in sd.games);
  console.log(stuOk ? "PASS the coach sees the student's lessons and plans" : "FAIL student panel " + JSON.stringify(sd).slice(0, 300));
  const noStu = await K("/api/admin/student?id=999999999");
  console.log(noStu.error ? "PASS an unknown student is refused" : "FAIL unknown student");
  // the coaches' private notes about a student
  await K("/api/admin/student-notes", { id: x1.user_id, notes: "Loves the London System. Rushes in time trouble." });
  const sd2 = await K("/api/admin/student?id=" + x1.user_id), meNow = await A("/api/me");
  const notesOk = sd2.student.coach_notes === "Loves the London System. Rushes in time trouble." && !JSON.stringify(meNow).includes("London System") && !!(await K("/api/admin/student-notes", { id: 999999999, notes: "x" })).error;
  console.log(notesOk ? "PASS coach notes are saved for coaches and never sent to the family" : "FAIL coach notes " + JSON.stringify(sd2.student).slice(0, 200));
  // one account holds at most 6 open requests (b1 is accepted but unpaid, b2 is waiting: 2 so far)
  const more = []; for (let i = 2; i < 6; i++) more.push(await A("/api/book", { ...who, date: days[i].date, time: days[i].times[0] }));
  const seventh = await A("/api/book", { ...who, date: days[6].date, time: days[6].times[0] });
  const capped = more.every((r) => r.ok) && !seventh.ok && /already have 6 lessons/.test(seventh.error || "");
  console.log(capped ? "PASS the 7th open request is refused" : "FAIL open request cap: " + JSON.stringify(seventh));
  const ids = [b1.id, b2.id, ...more.map((r) => r.id)]; for (const id of ids) await K("/api/admin/booking", { id, action: "cancel", reason: "test cleanup" }); // free the days again
  process.exit(pass && capped && stuOk && noStu.error && notesOk ? 0 : 1);
})();
