// Runs every test that works against the normal LOCAL server, one after another, and sums up.
//   npx wrangler dev --port 8799 --var MAINTENANCE:0   then   node tools/test-all.cjs [http://localhost:8799]
// It clears the local schedule first (bookings, days off, master classes) because the API test needs an empty one.
// Not included (they need their own server): code-test (8798, TEST_EMAIL_CODE), maint-test (8797, maintenance on),
// google-test (stand-in Google URLs in .dev.vars) and video-test (needs a room and links).
const { spawnSync, execSync } = require("child_process");
const BASE = process.argv[2] || "http://localhost:8799", CC = __dirname + "/..";
const TESTS = ["api-test", "board-test", "course-test", "coaches-test", "teacher-test", "class-test", "class-end-test", "book-ui-test", "plan-test", "plan-ui-test", "delete-test", "versus-test", "versus-ui-test", "phone-check"];
if (!/localhost|127\.0\.0\.1/.test(BASE)) { console.log("Local servers only."); process.exit(1); }
execSync(`npx wrangler d1 execute royal-fork-coaching --local --command "DELETE FROM bookings; DELETE FROM blocked_days; DELETE FROM master_rsvps; DELETE FROM master_classes"`, { cwd: CC, stdio: "ignore" });
const bad = [];
for (const t of TESTS) {
  const st = Date.now(), r = spawnSync(process.execPath, [`${__dirname}/${t}.cjs`, BASE], { cwd: CC, encoding: "utf8", timeout: 300000 });
  const out = (r.stdout || "") + (r.stderr || ""), failed = r.status !== 0 || / FAILED|^FAIL /m.test(out);
  console.log(`${failed ? "FAIL" : "ok  "} ${t} (${Math.round((Date.now() - st) / 1000)}s)`);
  if (failed) { bad.push(t); console.log(out.split("\n").filter((l) => /^FAIL|Error/.test(l)).slice(0, 5).map((l) => "     " + l).join("\n")); }
}
console.log(bad.length ? `\n${bad.length} test file(s) failed: ${bad.join(", ")}` : `\nALL ${TESTS.length} TEST FILES PASSED`);
process.exit(bad.length ? 1 : 0);
