// Local test of Google sign-in with a stand-in Google server (no real Google account).
// .dev.vars needs: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_AUTH_URL=http://localhost:8790/auth,
// GOOGLE_TOKEN_URL=http://localhost:8790/token, GOOGLE_USERINFO_URL=http://localhost:8790/userinfo
// Run: node tools/google-test.cjs http://localhost:8799
const http = require("http"), BASE = process.argv[2] || "http://localhost:8799";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const who = { sub: "g-" + Date.now(), email: `g${Date.now()}@example.com`, email_verified: true, name: "Google Kid" };
let gotSecret = "";
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://localhost:8790");
  if (u.pathname === "/auth") { res.writeHead(302, { location: u.searchParams.get("redirect_uri") + "?code=abc&state=" + u.searchParams.get("state") }); return res.end(); }
  if (u.pathname === "/token") { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { gotSecret = new URLSearchParams(b).get("client_secret"); res.end(JSON.stringify({ access_token: "tok" })); }); return; }
  if (u.pathname === "/userinfo") { res.writeHead(req.headers.authorization === "Bearer tok" ? 200 : 401); return res.end(JSON.stringify(who)); }
  res.writeHead(404); res.end();
}).listen(8790, run);
async function signIn(next) {
  const jar = {};
  const keep = (r) => (r.headers.getSetCookie?.() || []).forEach((c) => { const [kv] = c.split(";"); const [k, v] = kv.split("="); jar[k] = v; });
  const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => k + "=" + v).join("; ");
  let r = await fetch(BASE + "/api/auth/google?next=" + encodeURIComponent(next), { redirect: "manual" }); keep(r);
  const toGoogle = r.headers.get("location");
  r = await fetch(toGoogle, { redirect: "manual" });
  const back = r.headers.get("location");
  r = await fetch(back, { redirect: "manual", headers: { cookie: ck() } }); keep(r);
  return { toGoogle, back, done: r.headers.get("location"), status: r.status, cookie: ck() };
}
async function run() {
  try {
    const me0 = await (await fetch(BASE + "/api/me")).json();
    ok(me0.google === true, "the site says Google sign-in is on");
    const a = await signIn("/book");
    ok(a.toGoogle.startsWith("http://localhost:8790/auth?") && a.toGoogle.includes("scope=openid+email+profile") && a.toGoogle.includes(encodeURIComponent(BASE + "/api/auth/google/callback")), "sends the person to Google with the right return address");
    ok(a.status === 302 && a.done === "/book", "comes back to the page they were on: " + a.done);
    ok(gotSecret === "test-secret", "uses the site's own Google secret");
    const me = await (await fetch(BASE + "/api/me", { headers: { cookie: a.cookie } })).json();
    ok(me.user && me.user.email === who.email && me.user.name === "Google Kid", "a new account is made from the Google name and email");
    const b = await signIn("/account");
    const me2 = await (await fetch(BASE + "/api/me", { headers: { cookie: b.cookie } })).json();
    ok(me2.user && me2.user.email === who.email, "signing in again uses the same account");
    const pw = await fetch(BASE + "/api/login", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: who.email, password: "" }) });
    ok(pw.status === 401 && /Google/.test((await pw.json()).error), "a Google account cannot be opened with an empty password");
    const bad = await fetch(BASE + "/api/auth/google/callback?code=abc&state=forged", { redirect: "manual" });
    ok(bad.headers.get("location") === "/login?google=expired", "a forged return from Google is refused");
    const evil = await signIn("//evil.example/x");
    ok(evil.done === "/account", "cannot be bounced to another website");
    who.email_verified = false; who.sub = "g2-" + Date.now(); who.email = "x" + who.email;
    const nv = await signIn("/account");
    ok(nv.done === "/login?google=unverified", "an unverified Google email is refused");
  } catch (e) { console.log("FAIL " + e.message); fails++; }
  console.log(fails ? fails + " FAILED" : "ALL PASSED"); mock.close();
}
