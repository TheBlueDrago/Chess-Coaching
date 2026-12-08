// Maintenance mode against a LOCAL server with MAINTENANCE = "1" (the wrangler.toml default):
//   npx wrangler dev --port 8797   then   node tools/maint-test.cjs http://localhost:8797
// (The other tests need the site open: start them with --var MAINTENANCE:0.)
const BASE = process.argv[2] || "http://localhost:8797", KEY = process.argv[3] || "local-test-key-123", START = "local-start-pass-123";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
function client() {
  let cookies = {};
  const f = async (path, body, raw) => {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", redirect: "manual", headers: { "content-type": "application/json", origin: BASE, cookie: Object.entries(cookies).map(([k, v]) => k + "=" + v).join("; ") }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const [kv] = sc.split(";"); const i = kv.indexOf("="); cookies[kv.slice(0, i)] = kv.slice(i + 1); }
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (e) {}
    return { status: r.status, text, ...j };
  };
  f.cookies = cookies; return f;
}
(async () => {
  const V = client();
  let r = await V("/");
  ok(r.status === 503 && r.text.includes("We will be back soon"), "a visitor sees the maintenance page on the home page");
  r = await V("/book"); ok(r.status === 503 && r.text.includes("back soon"), "and on other pages");
  r = await V("/api/slots"); ok(r.status === 503 && r.maintenance, "the public API is closed too");
  r = await V("/styles.css"); ok(r.status === 200, "styles still load (for the maintenance page)");
  r = await V("/__owner/vidishistuff"); ok(r.status === 200 && r.text.includes("Owner access"), "the owner page opens");
  r = await V("/__teacher/teacherlogin"); ok(r.status === 200 && r.text.includes("Teacher sign-in"), "the teacher sign-in opens");
  r = await V("/api/owner/pass", { key: "wrong-key" }); ok(r.status === 401, "a wrong admin key is refused");
  r = await V("/api/owner/pass", { key: KEY }); ok(r.ok && V.cookies.rf_pass, "the admin key gives a pass");
  ok(/Max-Age=315360000/.test((await fetch(BASE + "/api/owner/pass", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ key: KEY }) })).headers.get("set-cookie") || ""), "the pass lasts for years");
  r = await V("/"); ok(r.status === 200 && !r.text.includes("We will be back soon"), "with the pass the home page opens");
  r = await V("/api/slots"); ok(r.status !== 503, "and the API works");
  ok((await V("/api/owner/pass")).pass === true, "the owner page knows this browser has a pass");

  // a signed-in coach gets in without a pass
  const T = client();
  r = await T("/api/teacher/login", { email: "nobody@example.com", password: START }); ok(r.status === 401, "teacher sign-in still checks the password");
  const { execSync } = require("child_process"), te = "mcoach" + Date.now() + "@example.com";
  const db = (sql) => execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "${sql}"`, { stdio: "ignore", cwd: __dirname + "/.." });
  db(`INSERT INTO users (email, name, pass_hash, salt, created_at) VALUES ('${te}', 'M Coach', '!', '', '2026-01-01')`);
  db(`INSERT INTO teachers (user_id, name, title, active, owner, start_pw, created_at) SELECT id, 'M Coach', '', 1, 0, 1, '2026-01-01' FROM users WHERE email = '${te}'`);
  r = await T("/api/teacher/login", { email: te, password: START });
  ok(r.ok, "a coach signs in during maintenance");
  r = await T("/"); ok(r.status === 200 && !r.text.includes("We will be back soon"), "a signed-in coach sees the real site");
  r = await T("/admin"); ok(r.status === 200 && !r.text.includes("We will be back soon"), "and the coach dashboard");
  db(`DELETE FROM teachers WHERE user_id IN (SELECT id FROM users WHERE email = '${te}')`); db(`DELETE FROM users WHERE email = '${te}'`);

  // owner takes every pass back
  const A = (p, b) => fetch(BASE + p, { method: b ? "POST" : "GET", headers: { "x-admin-key": KEY, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }).then((x) => x.json());
  const before = await A("/api/admin/passes"); ok(before.passes >= 1 && before.maintenance === true, "the dashboard shows " + before.passes + " passes");
  const rv = await A("/api/admin/passes/revoke", {}); ok(rv.ok && rv.removed >= 1, "the owner takes every pass back");
  r = await V("/"); ok(r.status === 503, "after that the pass no longer opens the site");
  r = await client()("/api/admin/passes"); ok(r.status === 503 || r.status === 401 || r.status === 403, "visitors can't see the pass count");
  console.log(fails ? fails + " FAILED" : "MAINTENANCE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})();
