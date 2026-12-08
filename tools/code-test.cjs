// Emailed sign-in codes against a LOCAL server started with a fixed test code:
//   npx wrangler dev --port 8798 --var TEST_EMAIL_CODE:246810
//   node tools/code-test.cjs http://localhost:8798
// Sign up, log in and teacher log in all need the code once email is on.
const { execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8798", CODE = "246810", START = "local-start-pass-123";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { stdio: "ignore", cwd: __dirname + "/.." });
function client() {
  let cookie = "";
  return async (path, body) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", origin: BASE, cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { status: r.status, cookie: !!sc, ...j };
  };
}
(async () => {
  const st = Date.now(), email = `code${st}@example.com`, S = client();
  const kid = { name: "Code Kid", email, password: "password123", agree: true, age: 9 };
  let r = await S("/api/signup", kid);
  ok(r.needCode && !r.cookie, "sign up first asks for the emailed code (no account yet)");
  ok(!(await S("/api/me")).user, "not signed in before the code");
  r = await S("/api/signup", { ...kid, code: "111111" });
  ok(r.status === 401 && !r.cookie, "a wrong code is refused");
  r = await S("/api/signup", { ...kid, code: CODE });
  ok(r.ok && r.cookie, "the right code makes the account");
  ok((await S("/api/me")).user, "signed in after the code");
  r = await S("/api/signup", { ...kid, code: CODE });
  ok(r.status === 400, "the same email can't sign up twice");

  const L = client();
  r = await L("/api/login", { email, password: "wrongpass" });
  ok(r.status === 401 && !r.needCode, "a wrong password gets no code");
  r = await L("/api/login", { email, password: "password123" });
  ok(r.needCode && !r.cookie, "the right password then asks for the code");
  r = await L("/api/login", { email, password: "password123", code: "000000" });
  ok(r.status === 401 && !r.cookie, "log in with a wrong code is refused");
  r = await L("/api/login", { email, password: CODE });
  ok(r.status === 401, "the code is not a password");
  r = await L("/api/login", { email, password: "password123", code: CODE });
  ok(r.ok && r.cookie, "log in with the code works");
  r = await client()("/api/login", { email, password: "password123", code: CODE });
  ok(r.status === 401, "a used code can't be used again");

  // five wrong tries burn the code
  const W = client(), e2 = `burn${st}@example.com`;
  await W("/api/signup", { ...kid, email: e2 });
  for (let i = 0; i < 5; i++) await W("/api/signup", { ...kid, email: e2, code: "99999" + i });
  r = await W("/api/signup", { ...kid, email: e2, code: CODE });
  ok(r.status === 401 && !r.cookie, "after 5 wrong codes even the right one is refused");

  // forgot password
  const R = client();
  r = await R("/api/reset", { email, password: "short" });
  ok(r.status === 400, "reset: a short new password is refused");
  r = await R("/api/reset", { email, password: "newpass456" });
  ok(r.needCode && !r.cookie, "reset asks for the emailed code");
  r = await R("/api/reset", { email, password: "newpass456", code: "123123" });
  ok(r.status === 401 && !r.cookie, "reset with a wrong code is refused");
  r = await R("/api/reset", { email, password: "newpass456", code: CODE });
  ok(r.ok && r.cookie, "reset with the code sets the new password");
  ok((await L("/api/me")).user === null, "reset signs out the old sessions");
  ok((await client()("/api/login", { email, password: "password123" })).status === 401, "the old password no longer works");
  ok((await client()("/api/login", { email, password: "newpass456" })).needCode, "the new password works (then the code)");
  r = await client()("/api/reset", { email: "nobody" + st + "@example.com", password: "newpass456" });
  ok(r.needCode, "an email with no account gets the same answer");

  // teacher log in
  const te = `tcode${st}@example.com`, T = client();
  db(`INSERT INTO users (email, name, pass_hash, salt, created_at) VALUES ('${te}', 'Code Coach', '!', '', '2026-01-01')`);
  db(`INSERT INTO teachers (user_id, name, title, active, owner, start_pw, created_at) SELECT id, 'Code Coach', '', 1, 0, 1, '2026-01-01' FROM users WHERE email = '${te}'`);
  r = await T("/api/teacher/login", { email: te, password: START });
  ok(r.needCode && !r.cookie, "teacher log in asks for the code too");
  r = await T("/api/teacher/login", { email: te, password: START, code: CODE });
  ok(r.ok && r.cookie, "teacher gets in with the code");
  db(`DELETE FROM teachers WHERE user_id IN (SELECT id FROM users WHERE email = '${te}')`);
  db(`DELETE FROM users WHERE email IN ('${te}', '${email}', '${e2}')`);
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})();
