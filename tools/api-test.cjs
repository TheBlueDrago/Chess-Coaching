// End-to-end API test against a running LOCAL server: node tools/api-test.cjs http://localhost:8799 <adminKey>
// Start from an empty local schedule first:
//   npx wrangler d1 execute royal-fork-coaching --local --command "DELETE FROM bookings; DELETE FROM blocked_days; DELETE FROM master_rsvps; DELETE FROM master_classes"
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123";
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; };
function client() {
  let cookie = "";
  return async (path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { status: r.status, ...j };
  };
}
(async () => {
  const email = `t${Date.now()}@example.com`, A = client(), admin = (p, b) => client()(p, b, { "x-admin-key": KEY });
  ok((await A("/api/me")).user === null, "logged out at start");
  ok((await A("/api/signup", { name: "Test Kid", email, password: "short", agree: true, age: 10 })).status === 400, "short password refused");
  ok((await A("/api/signup", { name: "Test Kid", email, password: "password123" })).status === 400, "must agree to terms");
  ok((await A("/api/signup", { name: "Test Kid", email, password: "password123", agree: true, age: 10 })).ok, "sign up");
  ok((await A("/api/signup", { name: "Again", email, password: "password123", agree: true, age: 10 })).status === 400, "duplicate email refused");
  let me = await A("/api/me"); ok(me.user && me.user.plan === "none", "logged in, no plan");
  ok(me.puzzleLimit === 5, "a free account gets 5 puzzles a day");
  { // free account (its own, so the member puzzle counts below stay the same)
    const F = client(); await F("/api/signup", { name: "Free Kid", email: "f" + email, password: "password123", agree: true, age: 10 });
    ok((await F("/api/bots")).allowed === 2, "a free account plays the Pawn and Knight bots");
    let n = 0, last; for (let i = 0; i < 8; i++) { last = await F("/api/puzzle"); if (last.puzzle) { n++; ok(last.limit === 5 || n > 1, "free puzzle shows a limit of 5"); await F("/api/puzzle/result", { id: last.id, ok: true }); } else break; }
    ok(n === 5 && last.status === 429 && last.free, "a free account stops at 5 puzzles a day (got " + n + ")");
  }
  ok(!(await client()("/api/bots")).allowed, "logged out: no bots");
  const slots = await A("/api/slots?len=60");
  ok(slots.days.length === 18 && slots.days.every((d) => [0, 6].includes(new Date(d.date + "T00:00:00Z").getUTCDay())), "18 weekend days offered");
  const open = slots.days.filter((d) => d.times.length >= 6 && !d.closed);
  ok(open.length >= 14, "schedule starts empty: " + open.length + " open days");
  // a month with at least 6 open days for the membership tests, other days for the rest
  const byMonth = {}; open.forEach((d) => (byMonth[d.date.slice(0, 7)] ||= []).push(d));
  const M = Object.values(byMonth).find((a) => a.length >= 6), other = open.filter((d) => !M.includes(d));
  ok(!!M && other.length >= 3, "found a month for membership tests: " + (M && M[0].date.slice(0, 7)));
  const day = other[0];

  // single lesson -> request; coach accepts; pay window; one class a day
  let b1 = await A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Intermediate 2", len: 60, mode: "offline", date: day.date, time: day.times[0] });
  ok(b1.ok && b1.kind === "single" && b1.price === 4500 && b1.payBy && b1.payBy.date < day.date, "in-person 1 hour single lesson costs $45, pay by the day before");
  let mine = (await A("/api/bookings")).bookings.find((x) => x.id === b1.id);
  ok(mine.status === "requested" && !mine.canPay, "new booking waits for the coach, cannot pay yet");
  ok((await A("/api/checkout", { kind: "lesson", item: b1.id })).status === 503, "checkout says payments not set up yet");
  ok((await A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Intermediate 2", len: 30, mode: "online", date: day.date, time: day.times[4] })).status === 400, "only one class a day: a second time that day is refused");
  const d30 = (await A("/api/slots?len=30")).days.find((d) => d.date === day.date);
  ok(d30.booked && d30.times.length === 0, "the booked day shows no times at all");
  ok((await A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Intermediate 2", len: 30, mode: "online", date: "2020-01-04", time: "10:00" })).status === 400, "past or non-weekend day refused");
  ok((await client()("/api/admin/overview")).status === 401, "coach tools need the key");
  let ov = await admin("/api/admin/overview"); ok(ov.bookings.some((x) => x.id === b1.id && x.status === "requested"), "coach sees the new request");
  ok((await admin("/api/admin/booking", { id: b1.id, action: "plan", plan: "too early" })).status === 400, "no plan on a lesson that is not accepted yet");
  ok((await admin("/api/admin/booking", { id: b1.id, action: "accept" })).ok, "coach accepts");
  ok((await admin("/api/admin/booking", { id: b1.id, action: "plan", plan: "  10 fork puzzles a day.\nPlay one 15 minute game.  " })).plan === "10 fork puzzles a day.\nPlay one 15 minute game.", "coach saves a practice plan");
  ok((await A("/api/bookings")).bookings.find((x) => x.id === b1.id).plan === "10 fork puzzles a day.\nPlay one 15 minute game.", "the family sees the plan");
  ok((await admin("/api/admin/booking", { id: b1.id, action: "plan", plan: "" })).ok && !(await A("/api/bookings")).bookings.find((x) => x.id === b1.id).plan, "an empty plan removes it");
  mine = (await A("/api/bookings")).bookings.find((x) => x.id === b1.id);
  ok(mine.status === "confirmed" && mine.canPay, "accepted single lesson can now be paid");
  ok((await admin("/api/admin/booking", { id: b1.id, action: "accept" })).status === 400, "cannot accept twice");
  ok((await admin("/api/admin/sweep", {})).ok, "the 24 hour sweep runs");
  ok((await A("/api/bookings")).bookings.find((x) => x.id === b1.id).status === "confirmed", "sweep leaves lessons more than 24 hours away");
  const early = await A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Intermediate 2", len: 30, mode: "online", date: other[1].date, time: other[1].times[0] });
  const ec = await admin("/api/admin/booking", { id: early.id, action: "cancel", reason: "Test" });
  ok(ec.ok && !ec.credit, "coach cancels a single lesson more than 24 hours before: it just stays canceled");
  ok((await A("/api/slots?len=30")).days.find((d) => d.date === other[1].date).times.length > 0, "a canceled lesson opens its day again");

  // Master: 3 classes a month, max two 1 hour, one in-person 30
  ok((await admin("/api/admin/plan", { email, plan: "master", months: 1 })).ok, "coach sets Master");
  me = await A("/api/me"); ok(me.user.plan === "master" && me.puzzleLimit === null, "Master active, unlimited puzzles");
  const bk = async (len, mode, d) => A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", level: "Intermediate 2", len, mode, date: d.date, time: d.times[0] });
  let m1 = await bk(60, "online", M[0]); ok(m1.kind === "member" && m1.price === 0 && !m1.payBy, "Master: 1 hour class included");
  let m2 = await bk(30, "offline", M[1]); ok(m2.kind === "member", "Master: one 30 min class in person included");
  let m3 = await bk(30, "offline", M[2]); ok(m3.kind === "single" && m3.price === 2500, "Master: a second in-person 30 min is paid ($25)");
  let m4 = await bk(60, "online", M[3]); ok(m4.kind === "member", "Master: a 30 min class turned into 1 hour is included");
  let m5 = await bk(30, "online", M[4]); ok(m5.kind === "single" && m5.price === 1500, "Master: a 4th class that month is paid ($15)");
  const sl = await A("/api/slots?len=30"); ok(sl.usage[M[0].date.slice(0, 7)].total === 3, "slots show 3 classes used that month");
  // master classes
  const mcNew = await admin("/api/admin/masterclass", { title: "Endgames", date: M[0].date, time: "17:00", len: 60, details: "Rook endings" });
  ok(mcNew.members >= 1, "coach announces a master class to Master members");
  let mcs = (await A("/api/masterclasses")).classes.filter((m) => m.id === mcNew.id); ok(mcs.length === 1 && mcs[0].going === 0, "Master member sees the master class");
  ok((await A("/api/masterclasses/rsvp", { id: mcs[0].id, going: true })).ok, "Master member says they're coming");
  mcs = (await A("/api/masterclasses")).classes.filter((m) => m.id === mcNew.id); ok(mcs[0].going === 1 && mcs[0].me, "RSVP counted");
  ov = await admin("/api/admin/overview"); const om = ov.masters.find((m) => m.id === mcNew.id); ok(om.going === 1 && om.who === "Test Kid", "coach sees who is coming");
  const pz = await A("/api/puzzle"); ok(pz.puzzle && pz.puzzle.fen && pz.limit === null && pz.stats.rating === 800, "Master gets puzzles, starting at a puzzle rating of 800");
  const res = await A("/api/puzzle/result", { id: pz.id, ok: true }); ok(res.ok && res.change > 0 && res.stats.solved === 1, "solving raises the rating by " + res.change);
  ok((await A("/api/puzzle/result", { id: pz.id, ok: true })).ok === false, "the same puzzle can't be counted twice");
  const pw = await A("/api/puzzle?kind=win"); ok(pw.puzzle && pw.puzzle.win && !pw.puzzle.mate, "win-material puzzles can be chosen");
  ok((await A("/api/course/tactics")).course, "Master opens the tactics course");
  const cl = await A("/api/courses"); ok(cl.courses.every((c) => c.owned && c.included), "courses included for Master");
  ok(cl.courses[0].puzzles >= 25, "the tactics course has " + cl.courses[0].puzzles + " puzzles");
  const full = await A("/api/course/tactics"); ok(!full.preview && full.course.lessons.some((l) => l.drills && l.drills.length >= 2), "owners get every lesson with practice drills");

  // Starter: limits
  ok((await admin("/api/admin/plan", { email, plan: "starter", months: 1 })).ok, "coach sets Starter");
  ok((await A("/api/masterclasses")).classes.length === 0 && (await A("/api/masterclasses/rsvp", { id: mcs[0].id, going: true })).status === 403, "master classes are for Master only");
  const pv = await A("/api/course/openings"); ok(pv.preview && !pv.course.lessons[0].locked && pv.course.lessons.slice(1).every((l) => l.locked && !l.moves), "Starter must buy courses: only lesson 1 is a free preview");
  const pv2 = await client()("/api/course/tactics"); ok(pv2.status === 401, "logged-out visitors cannot open courses (account needed)");
  ok((await A("/api/courses")).courses[0].price === 1000, "Starter pays half price ($10)");
  ok((await A("/api/puzzle")).resumed === true, "a refresh brings back the same unfinished puzzle");
  let n = 0, last; for (let i = 0; i < 30; i++) { last = await A("/api/puzzle"); if (last.puzzle) { n++; await A("/api/puzzle/result", { id: last.id, ok: false }); } else break; }
  ok(n === 24 && last.status === 429, `Starter stops at 25 puzzles a day (got ${n + 2} with the 2 earlier ones)`);

  // coach cancels a day -> the member class becomes a make-up credit
  const blk = await admin("/api/admin/block", { date: M[0].date, reason: "Tournament", on: true });
  ok(blk.ok && blk.canceled === 1, "coach cancels the day: " + blk.canceled + " lesson canceled");
  me = await A("/api/me"); ok(me.user.makeup60 === 1 && me.user.makeup30 === 0, `member class turned into a make-up credit (got ${me.user.makeup60} x 1 hour, ${me.user.makeup30} x 30 min)`);
  const dm = await bk(30, "online", M[5]); ok(dm.kind === "member", "Starter books a membership class");
  const dc = await admin("/api/admin/booking", { id: dm.id, action: "decline", reason: "Busy" });
  ok(dc.ok && dc.credit, "coach declines it: the member gets a make-up class");
  const bl = (await A("/api/slots?len=30")).days.find((d) => d.date === M[0].date); ok(bl.closed && bl.reason === "Tournament", "canceled day shows as closed with the reason");
  const mk = await bk(60, "online", other[2]); ok(mk.kind === "makeup" && mk.price === 0, "make-up class books for free");
  // student cancel
  const list = await A("/api/bookings"); ok(list.bookings.length >= 8, "student sees their lessons");
  const c1 = await A("/api/bookings/cancel", { id: mk.id }); ok(c1.ok && c1.credit, "canceling a make-up class gives the credit back");
  // logout / login
  await A("/api/logout", {}); ok((await A("/api/me")).user === null, "log out");
  ok((await A("/api/login", { email, password: "wrongpass" })).status === 401, "wrong password refused");
  ok((await A("/api/login", { email, password: "password123" })).ok, "log in");
  ok((await A("/api/login", { email, password: "password123" }, { origin: "https://evil.example" })).status === 403, "other sites cannot post");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
})();
// (appended) saving: assessment once a month, course progress, puzzle resume, level required
(async () => {
  await new Promise((r) => setTimeout(r, 6000));
  const A = client(), email = `s${Date.now()}@example.com`;
  await A("/api/signup", { name: "Save Kid", email, password: "password123", agree: true, age: 10 });
  ok((await client()("/api/slots")).status === 401, "logged-out visitors cannot see lesson times");
  ok((await A("/api/assessment")).state === null, "no assessment yet");
  ok((await A("/api/assessment", { state: { phase: "puzzles", results: [true, false], cur: 1 } })).ok, "assessment saves mid-way");
  const a1 = await A("/api/assessment"); ok(a1.state.phase === "puzzles" && a1.state.results.length === 2 && !a1.done, "a refresh gets the saved assessment back");
  ok((await A("/api/assessment", { state: { phase: "done" }, done: true, level: "Intermediate 2" })).ok, "assessment finished");
  ok((await A("/api/assessment", { state: { phase: "puzzles", results: [] } })).status === 409, "can't restart the assessment the same month");
  const a2 = await A("/api/assessment"); ok(a2.done && a2.level === "Intermediate 2" && /^\d{4}-\d{2}-01$/.test(a2.retakeOn), "result kept, next one opens " + a2.retakeOn);
  ok((await A("/api/progress", { course: "tactics", data: { solved: { 0: [0, 1] }, cur: 3 } })).ok, "course progress saves");
  const pr = await A("/api/progress?course=tactics"); ok(pr.data.cur === 3 && pr.data.solved[0].length === 2, "course progress comes back after a refresh");
  const day = (await A("/api/slots?len=30")).days.find((d) => d.times.length);
  ok((await A("/api/book", { studentName: "Test Kid", studentAge: 10, parentName: "Pat Kid", parentPhone: "555-123-4567", len: 30, mode: "online", date: day.date, time: day.times[0] })).status === 400, "booking needs a level");
  console.log(fails ? `${fails} FAILED (with saving checks)` : "SAVING CHECKS PASSED");
})();
