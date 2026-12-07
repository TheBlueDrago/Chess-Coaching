// End-to-end API test against a running server: node tools/api-test.cjs http://localhost:8799 <adminKey>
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
  ok((await A("/api/signup", { name: "Test Kid", email, password: "short", agree: true })).status === 400, "short password refused");
  ok((await A("/api/signup", { name: "Test Kid", email, password: "password123" })).status === 400, "must agree to terms");
  ok((await A("/api/signup", { name: "Test Kid", email, password: "password123", agree: true })).ok, "sign up");
  ok((await A("/api/signup", { name: "Again", email, password: "password123", agree: true })).status === 400, "duplicate email refused");
  let me = await A("/api/me"); ok(me.user && me.user.plan === "none", "logged in, no plan");
  ok((await A("/api/puzzle")).status === 403, "puzzles locked without membership");
  ok((await A("/api/bots")).status === 403, "bots locked without membership");
  const slots = await A("/api/slots?len=60");
  ok(slots.days.length === 10 && slots.days.every((d) => [0, 6].includes(new Date(d.date + "T00:00:00Z").getUTCDay())), "10 weekend days offered");
  const day = slots.days.find((d) => d.times.length >= 6 && !d.closed), day2 = slots.days.filter((d) => d.times.length >= 6)[2];
  ok(!!day, "a day with free times: " + (day && day.date));
  // single lesson (no Stripe locally) -> request
  let b1 = await A("/api/book", { len: 60, mode: "offline", date: day.date, time: day.times[0] });
  ok(b1.ok && b1.kind === "single" && b1.price === 4500 && b1.status === "requested", "in-person 1 hour single lesson costs $45 (request)");
  ok((await A("/api/book", { len: 30, mode: "online", date: day.date, time: day.times[0] })).status === 400, "same time cannot be double booked");
  const s30 = await A("/api/slots?len=30"), d30 = s30.days.find((d) => d.date === day.date);
  ok(!d30.times.includes(day.times[0]) && !d30.times.includes(addMin(day.times[0], 30)), "booked hour removed from free 30 min times");
  ok((await A("/api/book", { len: 30, mode: "online", date: "2020-01-04", time: "10:00" })).status === 400, "past or non-weekend day refused");
  ok((await A("/api/checkout", { kind: "plan", item: "master" })).status === 503, "checkout says payments not set up yet");
  // coach makes them Master
  ok((await client()("/api/admin/overview")).status === 401, "coach tools need the key");
  ok((await admin("/api/admin/plan", { email, plan: "master", months: 1 })).ok, "coach sets Master");
  me = await A("/api/me"); ok(me.user.plan === "master" && me.puzzleLimit === null, "Master active, unlimited puzzles");
  const free = (await A("/api/slots?len=30")).days.find((d) => d.date === day2.date).times;
  const free60 = (await A("/api/slots?len=60")).days.find((d) => d.date === day2.date).times;
  let m1 = await A("/api/book", { len: 60, mode: "online", date: day2.date, time: free60[free60.length - 1] });
  ok(m1.kind === "member" && m1.price === 0, "Master: 1 hour class included");
  let m2 = await A("/api/book", { len: 30, mode: "offline", date: day2.date, time: free[0] });
  ok(m2.kind === "member", "Master: one 30 min class in person included");
  let m3 = await A("/api/book", { len: 30, mode: "offline", date: day2.date, time: free[2] });
  ok(m3.kind === "single" && m3.price === 2500, "Master: a second in-person 30 min is paid ($25)");
  let m4 = await A("/api/book", { len: 30, mode: "online", date: day2.date, time: free[4] });
  ok(m4.kind === "member", "Master: second 30 min online included");
  let m5 = await A("/api/book", { len: 30, mode: "online", date: day2.date, time: free[6] });
  ok(m5.kind === "single" && m5.price === 1500, "Master: a third 30 min that week is paid ($15)");
  const pz = await A("/api/puzzle"); ok(pz.puzzle && pz.puzzle.fen && pz.limit === null, "Master gets puzzles");
  ok((await A("/api/course/tactics")).course, "Master opens the tactics course");
  const cl = await A("/api/courses"); ok(cl.courses.every((c) => c.owned && c.included), "courses included for Master");
  // Starter: limits
  ok((await admin("/api/admin/plan", { email, plan: "starter", months: 1 })).ok, "coach sets Starter");
  ok((await A("/api/course/openings")).status === 403, "Starter must buy courses");
  ok((await A("/api/courses")).courses[0].price === 1000, "Starter pays half price ($10)");
  let n = 0, last; for (let i = 0; i < 30; i++) { last = await A("/api/puzzle"); if (last.puzzle) n++; else break; }
  ok(n === 24 && last.status === 429, `Starter stops at 25 puzzles a day (got ${n + 1} with the earlier one)`);
  // coach cancels a day -> member classes become make-up credits
  const blk = await admin("/api/admin/block", { date: day2.date, reason: "Tournament", on: true });
  ok(blk.ok && blk.canceled >= 5, "coach cancels the day: " + blk.canceled + " lessons canceled");
  me = await A("/api/me"); ok(me.user.makeup60 === 1 && me.user.makeup30 === 2, "member classes turned into make-up credits (1 x 1 hour, 2 x 30 min)");
  const bl = (await A("/api/slots?len=30")).days.find((d) => d.date === day2.date); ok(bl.closed && bl.reason === "Tournament", "canceled day shows as closed with the reason");
  const mk = await A("/api/book", { len: 60, mode: "online", date: day.date, time: (await A("/api/slots?len=60")).days.find((d) => d.date === day.date).times.slice(-1)[0] });
  ok(mk.kind === "makeup" && mk.price === 0, "make-up class books for free");
  // student cancel
  const bk = await A("/api/bookings"); ok(bk.bookings.length >= 6, "student sees their lessons");
  const c1 = await A("/api/bookings/cancel", { id: mk.id }); ok(c1.ok && c1.credit, "canceling a make-up class gives the credit back");
  // logout / login
  await A("/api/logout", {}); ok((await A("/api/me")).user === null, "log out");
  ok((await A("/api/login", { email, password: "wrongpass" })).status === 401, "wrong password refused");
  ok((await A("/api/login", { email, password: "password123" })).ok, "log in");
  ok((await A("/api/login", { email, password: "password123" }, { origin: "https://evil.example" })).status === 403, "other sites cannot post");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
})();
function addMin(t, m) { const [h, mm] = t.split(":").map(Number), x = h * 60 + mm + m; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); }
