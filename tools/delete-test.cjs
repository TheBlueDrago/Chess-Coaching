// Changing the password and deleting an account against a LOCAL server with the site open:
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/delete-test.cjs http://localhost:8799
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", KEY = process.argv[3] || "local-test-key-123", CC = __dirname + "/..";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const client = () => { let cookie = ""; return async (p, b) => { const r = await fetch(BASE + p, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; let j = {}; try { j = await r.json(); } catch (e) {} return { status: r.status, ...j }; }; };
const K = async (p, b) => (await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify(b) })).json();
const rows = (sql) => JSON.parse(execSync(`npx wrangler d1 execute royal-fork-coaching --local --json --command "${sql}"`, { cwd: CC, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
(async () => {
  const A = client(), email = `del${Date.now()}@example.com`;
  ok((await client()("/api/account/delete", { password: "x" })).status === 401, "needs to be signed in");
  await A("/api/signup", { name: "Del Kid", email, password: "password123", agree: true, age: 11 });
  const s = await A("/api/slots?len=30"), d = s.days.find((x) => x.times.length && !x.closed);
  const b = await A("/api/book", { studentName: "Del Kid", studentAge: 11, parentName: "Del Parent", parentPhone: "555-777-8888", level: "Beginner 1", len: 30, mode: "online", date: d.date, time: d.times[0], teacher: s.teachers && s.teachers[0] ? s.teachers[0].id : 0 });
  ok(b.ok, "booked a lesson");
  await A("/api/puzzle");
  ok((await A("/api/account/delete", { password: "wrong-pass" })).status === 401, "a wrong password is refused");
  const blocked = await A("/api/account/delete", { password: "password123" });
  ok(blocked.status === 400 && /upcoming lesson/.test(blocked.error), "an upcoming lesson must be canceled first");
  await K("/api/admin/booking", { id: b.id, action: "cancel", reason: "test" });
  // change password while signed in
  const B = client(); await B("/api/login", { email, password: "password123" });
  ok((await A("/api/account/password", { current: "nope-nope", next: "newpass456" })).status === 401, "changing the password needs the current one");
  ok((await A("/api/account/password", { current: "password123", next: "short" })).status === 400, "the new password needs 8 characters");
  ok((await A("/api/account/password", { current: "password123", next: "newpass456" })).ok && (await A("/api/me")).user, "password changed, still signed in here");
  ok((await B("/api/me")).user === null, "other devices are signed out");
  ok((await client()("/api/login", { email, password: "password123" })).status === 401 && (await client()("/api/login", { email, password: "newpass456" })).ok, "the new password works, the old one does not");
  const gone = await A("/api/account/delete", { password: "newpass456" });
  ok(gone.ok, "the account is deleted");
  ok((await A("/api/me")).user === null, "signed out after deleting");
  ok(!rows(`SELECT id FROM users WHERE email = '${email}'`).length, "the user row is gone");
  ok(!rows(`SELECT id FROM bookings WHERE id = ${b.id}`).length, "their lessons are gone");
  ok((await client()("/api/login", { email, password: "newpass456" })).status === 401, "cannot log in again");
  console.log(fails ? `${fails} FAILED` : "DELETE CHECKS PASSED"); process.exit(fails ? 1 : 0);
})();
