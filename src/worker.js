// Royal Fork Chess Coaching: accounts, bookings, memberships, master classes, puzzles, courses, payments and coach tools.
import { COURSES } from "./courses.js";
import PUZZLES from "./puzzles.json";
import { ClassRoom } from "./classroom.js";
import Chess from "../public/js/engine.js";
import { PlayLobby, PlayMatch, TIME_CONTROLS, SAYINGS, createMatch } from "./playroom.js";
export { ClassRoom, PlayLobby, PlayMatch };

/* ---------------- prices and plans (server side, the only source of truth) ---------------- */
const LESSON_PRICES = { online: { 30: 1500, 60: 2500 }, offline: { 30: 2500, 60: 4500 } };
// total = classes a calendar month; max60 = how many of them may be 1 hour; offline = in-person 30 minute classes allowed
const PLANS = {
  starter: { name: "Starter", price: 4000, total: 3, max60: 0, offline: 0, puzzlesPerDay: 25, courseDiscount: 0.5 },
  master: { name: "Master", price: 7000, total: 3, max60: 2, offline: 1, puzzlesPerDay: Infinity, courseDiscount: 1 },
};
const MAX_OPEN_REQUESTS = 6; // lessons waiting for the coach or for payment, per account
const FREE_PUZZLES = 5, FREE_BOTS = 2; // free accounts: 5 puzzles a day, Pawn and Knight bots
const coursePrice = (env) => +(env.COURSE_PRICE_CENTS || 2000);
const TZ = "America/Chicago";
const SESSION_DAYS = 30;
const LEAD_HOURS = 36;      // book at least this far ahead, so the coach can accept and the student can pay
const PAY_BY_HOURS = 24;    // single lessons must be paid this long before they start
const HOLD = ["requested", "confirmed", "paid", "done"];

/* ---------------- small helpers ---------------- */
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const err = (msg, status = 400, extra = {}) => json({ error: msg, ...extra }, status);
const nowISO = () => new Date().toISOString();
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const escHTML = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length || !a.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}
const cleanEmail = (e) => String(e || "").trim().toLowerCase().slice(0, 200);
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// Central Time
function nowCT() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (+p.hour % 24) * 60 + +p.minute };
}
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dow = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const monthKey = (d) => d.slice(0, 7); // classes are counted per calendar month
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toHM = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const minutesUntil = (date, time) => { const n = nowCT(); return Math.round((Date.parse(date) - Date.parse(n.date)) / 6e4) + toMin(time) - n.minutes; };
const niceDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const niceTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
// when a single lesson must be paid by: 24 hours before it starts
function payBy(date, time) { const m = toMin(time); return { date: addDays(date, -1), time: toHM(m) }; }
function hours(env) { const [a, b] = String(env.HOURS || "10:00-18:00").split("-"); return [toMin(a), toMin(b)]; }
const planActive = (u) => u && u.plan !== "none" && PLANS[u.plan] && u.plan_until && u.plan_until >= nowCT().date;

/* ---------------- email (optional: needs RESEND_API_KEY) ---------------- */
const SITE = "https://royalfork.thebluedragonstriker.workers.dev";
const WHATSAPP = "https://chat.whatsapp.com/JWLwIqFKwJz2TcG5Ee0gVE"; // the group for in-person lessons (also in public/js/config.js)
// every email: a dark header with the gold knight, the message on a light card, a small footer
const mailHTML = (html) => `<div style="background:#efe8dc;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;border-collapse:collapse">
<tr><td style="background:#14110f;border-radius:14px 14px 0 0;padding:16px 22px"><a href="${SITE}" style="text-decoration:none"><img src="${SITE}/email-logo.png" width="40" height="40" alt="" style="vertical-align:middle;border:0"><span style="color:#f7f2ea;font:bold 18px Georgia,serif;vertical-align:middle;margin-left:10px">Royal Fork Chess Coaching</span></a></td></tr>
<tr><td style="background:#ffffff;padding:24px 22px;font-size:15px;line-height:1.6;color:#2b2420">${html}</td></tr>
<tr><td style="background:#f7f2ea;border-radius:0 0 14px 14px;padding:12px 22px;font-size:12px;color:#8a7d70">Royal Fork Chess Coaching &middot; <a href="${SITE}" style="color:#8a5f1d">Visit the website</a></td></tr>
</table></div>`;
async function mail(env, to, subject, html) {
  if (!env.RESEND_API_KEY || !to) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM || "Royal Fork Chess Coaching <onboarding@resend.dev>", to: [to], subject, html: mailHTML(html) }) });
    return r.ok;
  } catch (e) { return false; }
}
const lessonText = (b) => `${b.len === 60 ? "1 hour" : "30 minute"} ${b.mode === "offline" ? "in-person" : "online"} lesson on ${niceDay(b.date)} at ${niceTime(b.time)} (Central Time)`;


/* ---------------- emailed sign-in codes ----------------
   Sign up, log in and teacher log in all need a 6 digit code sent to the email.
   First call (no code): checks everything, emails a code and answers { needCode: true }.
   Second call (with code): checks the code, then signs in. Codes last 10 minutes, 5 tries.
   Until RESEND_API_KEY is set the code step is off, so nobody is locked out.
   TEST_EMAIL_CODE (only in .dev.vars for local tests) skips the email and uses that code. */
const sha = async (t) => hex(await crypto.subtle.digest("SHA-256", enc.encode(t)));
async function needCode(env, email, purpose, given) {
  // the code step switches itself on once email works (RESEND_API_KEY is set)
  if (!env.RESEND_API_KEY && !env.TEST_EMAIL_CODE) return null;
  const now = Date.now();
  given = String(given || "").replace(/D/g, "");
  if (!given) {
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n, MAX(CASE WHEN purpose = ? AND used = 0 THEN sent_at END) AS last FROM email_codes WHERE email = ? AND sent_at > ?").bind(purpose, email, now - 3600000).first();
    if (recent.last && now - recent.last < 45000) return json({ needCode: true, sentTo: email, again: true });
    if (recent.n >= 6) return err("Too many codes asked for. Please wait an hour and try again.", 429);
    const code = env.TEST_EMAIL_CODE ? String(env.TEST_EMAIL_CODE) : String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    if (!env.TEST_EMAIL_CODE) {
      const sent = await mail(env, email, `Your Royal Fork code: ${code}`,
        `<p>Your Royal Fork Chess Coaching code is:</p><p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:10px 0">${code}</p><p>Type it on the page to ${{ signup: "finish making your account", reset: "set a new password" }[purpose] || "log in"}. It works for 10 minutes.</p><p style="color:#8a7d70">Did not ask for this? You can ignore this email. Nobody can get in without the code.</p>`);
      if (!sent) return err("We could not send the code email right now. Please try again in a few minutes.", 503);
    }
    await env.DB.prepare("DELETE FROM email_codes WHERE email = ? AND purpose = ? AND used = 0").bind(email, purpose).run();
    await env.DB.prepare("INSERT INTO email_codes (email, purpose, code_hash, expires, tries, sent_at, used) VALUES (?, ?, ?, ?, 0, ?, 0)").bind(email, purpose, await sha(email + ":" + code), now + 600000, now).run();
    await env.DB.prepare("DELETE FROM email_codes WHERE sent_at < ?").bind(now - 86400000).run();
    return json({ needCode: true, sentTo: email });
  }
  const row = await env.DB.prepare("SELECT rowid AS id, * FROM email_codes WHERE email = ? AND purpose = ? AND used = 0 ORDER BY sent_at DESC LIMIT 1").bind(email, purpose).first();
  if (!row || row.expires < now) return err("That code has run out. Ask for a new one.", 401, { needCode: true });
  if (row.tries >= 5) return err("Too many wrong codes. Ask for a new one.", 401, { needCode: true });
  if (!safeEqual(await sha(email + ":" + given), row.code_hash)) {
    await env.DB.prepare("UPDATE email_codes SET tries = tries + 1 WHERE rowid = ?").bind(row.id).run();
    return err(row.tries >= 4 ? "Too many wrong codes. Ask for a new one." : "That code is not right. Check the email and try again.", 401, { needCode: true });
  }
  await env.DB.prepare("UPDATE email_codes SET used = 1 WHERE email = ? AND purpose = ?").bind(email, purpose).run();
  return null;
}

/* ---------------- sessions ---------------- */
function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|; )" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
async function currentUser(req, env) {
  const t = cookie(req, "rf_session");
  if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const su = (await env.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?").bind(t, Date.now()).first()) || null;
  if (su && await isBanned(env, su.email)) return null;
  return su;
}
const BANNED = "This account has been closed. Please contact the coach if you think this is a mistake.";
async function isBanned(env, email) { try { return !!(await env.DB.prepare("SELECT 1 FROM banned_emails WHERE email = ?").bind(String(email || "").toLowerCase()).first()); } catch (e) { return false; } }
async function startSession(env, userId) {
  const token = randHex(32);
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)").bind(token, userId, Date.now() + SESSION_DAYS * 864e5).run();
  return `rf_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
const LEVEL_NAMES = ["Beginner 1", "Beginner 2", "Beginner 3", "Intermediate 1", "Intermediate 2", "Intermediate 3", "Intermediate 4", "Advanced 1", "Advanced 2", "Advanced 3", "Advanced 4", "Advanced 5"];
const publicUser = (u) => u && ({
  name: u.name, email: u.email, age: u.age || null, plan: planActive(u) ? u.plan : "none", planName: planActive(u) ? PLANS[u.plan].name : null,
  planUntil: planActive(u) ? u.plan_until : null, renews: !!u.stripe_sub, hasPassword: !!u.pass_hash, makeup30: u.makeup30, makeup60: u.makeup60,
  puzzles: { rating: u.puzzle_rating || 800, solved: u.puzzles_solved || 0, failed: u.puzzles_failed || 0, streak: u.puzzle_streak || 0, best: u.puzzle_best || 0 },
});

/* ---------------- Stripe ---------------- */
function formEncode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") formEncode(v, key, out); else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(v));
  }
  return out.join("&");
}
async function stripe(env, path, params) {
  const r = await fetch("https://api.stripe.com/v1/" + path, { method: "POST", headers: { authorization: "Bearer " + env.STRIPE_SECRET_KEY, "content-type": "application/x-www-form-urlencoded" }, body: formEncode(params || {}) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || "Stripe error");
  return data;
}
async function verifyStripe(req, env, body) {
  const sig = req.headers.get("stripe-signature") || "";
  const t = (sig.split(",").find((x) => x.startsWith("t=")) || "").slice(2), v1s = sig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  if (!t || !v1s.length || Math.abs(Date.now() / 1000 - +t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${body}`)));
  return v1s.some((v) => safeEqual(v, mac));
}
async function refund(env, payRef) {
  if (!payRef || !env.STRIPE_SECRET_KEY) return false;
  try { await stripe(env, "refunds", { payment_intent: payRef }); return true; } catch (e) { return false; }
}

/* ---------------- bookings ---------------- */
// each teacher has their own days, hours and days off; one class a day per teacher
// (bookings from before teachers existed belong to the owner)
async function busyFor(env, from, to, T) {
  const mine = T ? "AND (teacher_id = ? OR (teacher_id IS NULL AND ? = 1))" : "";
  const q = env.DB.prepare(`SELECT date, time, len, status FROM bookings WHERE date >= ? AND date <= ? AND status IN ('requested','confirmed','paid','done') ${mine}`);
  return (await (T ? q.bind(from, to, T.user_id, T.owner ? 1 : 0) : q.bind(from, to)).all()).results;
}
const teacherDays = (T) => { const d = String((T && T.days) || "06").split("").map(Number).filter((x) => x >= 0 && x <= 6); return d.length ? d : [0, 6]; };
async function weekendDays(env, weeks = 9, T = null) {
  const { date } = nowCT(), days = [], want = teacherDays(T), per = want.length;
  for (let i = 0; days.length < weeks * per && i < weeks * 7 + 7; i++) { const d = addDays(date, i); if (want.includes(dow(d))) days.push(d); }
  const blocked = (await env.DB.prepare("SELECT date, reason FROM blocked_days WHERE date >= ?").bind(date).all()).results;
  const off = T ? (await env.DB.prepare("SELECT date, reason FROM teacher_days_off WHERE teacher_id = ? AND date >= ?").bind(T.user_id, date).all()).results : [];
  return { days, blocked: Object.fromEntries([...blocked, ...off].map((b) => [b.date, b.reason || ""])) };
}
async function pickTeacher(env, id, strict = false) {
  const all = (await env.DB.prepare("SELECT * FROM teachers WHERE active = 1 ORDER BY owner DESC, user_id").all()).results;
  return all.find((t) => t.user_id === +id) || (all.length === 1 || (!id && !strict) ? all[0] : null) || null;
}
function freeStarts(day, len, busy, env, T) {
  const [open, close] = T && /^\d\d:\d\d-\d\d:\d\d$/.test(T.hours || "") ? T.hours.split("-").map(toMin) : hours(env), out = [];
  if (busy.some((b) => b.date === day)) return out; // only one class a day: a booked day is full
  for (let t = open; t + len <= close; t += 30) {
    if (minutesUntil(day, toHM(t)) < LEAD_HOURS * 60) continue;
    out.push(toHM(t));
  }
  return out;
}
async function memberUse(env, u, mo) {
  const rows = (await env.DB.prepare("SELECT len, mode FROM bookings WHERE user_id = ? AND kind = 'member' AND status != 'canceled' AND date >= ? AND date <= ?").bind(u.id, mo + "-01", mo + "-31").all()).results;
  return { total: rows.length, long: rows.filter((r) => r.len === 60).length, offline: rows.filter((r) => r.mode === "offline").length };
}
const fitsPlan = (P, used, len, mode) => used.total < P.total && (len === 30 || used.long < P.max60) && (mode === "online" || (len === 30 && used.offline < P.offline));

// cancel (or decline) a booking; members get a make-up class when the coach cancels; paid lessons are refunded
async function cancelBooking(env, b, reason, byCoach, notify = true) {
  await env.DB.prepare("UPDATE bookings SET status = 'canceled', reason = ? WHERE id = ?").bind(reason || null, b.id).run();
  let refunded = false, credit = false;
  // the coach cancels a single lesson within 24 hours of it: refund plus a free make-up class
  const late = byCoach && b.kind === "single" && minutesUntil(b.date, b.time) < PAY_BY_HOURS * 60;
  if (b.kind === "makeup" || (byCoach && b.kind === "member") || late) {
    await env.DB.prepare(`UPDATE users SET ${b.len === 60 ? "makeup60 = makeup60 + 1" : "makeup30 = makeup30 + 1"} WHERE id = ?`).bind(b.user_id).run();
    credit = true;
  }
  if (b.status === "paid" || b.pay_ref) refunded = await refund(env, b.pay_ref);
  if (notify) {
    const u = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(b.user_id).first();
    if (u) await mail(env, u.email, "Your lesson was canceled", `<p>Hi ${escHTML(b.parent_name || u.name)},</p><p>The ${lessonText(b)}${b.student_name ? ` for <b>${escHTML(b.student_name)}</b>` : ""} was canceled${reason ? `: ${escHTML(reason)}` : ""}.</p>${refunded ? "<p>Your payment has been refunded.</p>" : ""}${credit ? "<p>You have a make-up class. Book it any weekend on the booking page.</p>" : ""}`);
  }
  return { refunded, credit };
}

// runs every 30 minutes: unpaid lessons inside 24 hours are canceled; master classes nobody joined are canceled
async function sweep(env) {
  const { date } = nowCT();
  const rows = (await env.DB.prepare("SELECT * FROM bookings WHERE kind = 'single' AND status IN ('requested','confirmed') AND date >= ? AND date <= ?").bind(addDays(date, -1), addDays(date, 2)).all()).results;
  let n = 0;
  for (const b of rows) {
    if (minutesUntil(b.date, b.time) > PAY_BY_HOURS * 60) continue;
    await cancelBooking(env, b, b.status === "requested" ? "The coach could not confirm it in time" : "It was not paid 24 hours before the lesson", false);
    n++;
  }
  // a reminder to the family about 3 hours before each lesson that is going ahead
  const soon = (await env.DB.prepare("SELECT b.*, u.email, u.name AS uname, t.name AS tname FROM bookings b JOIN users u ON u.id = b.user_id LEFT JOIN teachers t ON t.user_id = b.teacher_id WHERE COALESCE(b.reminded, 0) = 0 AND b.date >= ? AND b.date <= ? AND (b.status = 'paid' OR (b.kind != 'single' AND b.status = 'confirmed'))").bind(date, addDays(date, 1)).all().catch(() => ({ results: [] }))).results;
  for (const b of soon) {
    const left = minutesUntil(b.date, b.time);
    if (left > 180 || left < 0) continue;
    await env.DB.prepare("UPDATE bookings SET reminded = 1 WHERE id = ?").bind(b.id).run();
    await mail(env, b.email, `Lesson today at ${niceTime(b.time)}`, `<p>Hi ${escHTML(b.parent_name || b.uname)},</p><p>A reminder: ${b.student_name ? `<b>${escHTML(b.student_name)}</b> has a` : "you have a"} ${lessonText(b)}${b.tname ? ` with ${escHTML(b.tname)}` : ""}.</p>${b.mode === "online" ? `<p>A few minutes before the start, open your account page and press <b>Join class now</b>. A computer or tablet with a camera works best.</p>` : `<p>The place is shared in the <a href="${WHATSAPP}" style="color:#8a5f1d;font-weight:bold">WhatsApp group</a>.</p>`}<p><a href="${SITE}/account" style="color:#8a5f1d;font-weight:bold">Open your account</a></p>`);
    // and the coach, with the plan from the student's last lesson if there is one
    const coachTo = b.teacher_id ? ((await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(b.teacher_id).first()) || {}).email || env.COACH_EMAIL : env.COACH_EMAIL;
    const last = await env.DB.prepare("SELECT plan FROM bookings WHERE user_id = ? AND plan IS NOT NULL AND id != ? AND date <= ? ORDER BY date DESC, time DESC LIMIT 1").bind(b.user_id, b.id, b.date).first();
    await mail(env, coachTo, `Lesson today at ${niceTime(b.time)}: ${b.student_name || b.uname}`, `<p>A reminder: <b>${escHTML(b.student_name || b.uname)}</b>${b.student_age ? ` (age ${b.student_age})` : ""} has a ${lessonText(b)}${b.level ? `, level ${escHTML(b.level)}` : ""}.</p>${b.notes ? `<p>Notes from the family: ${escHTML(b.notes)}</p>` : ""}${last ? `<p>Plan from the last lesson:</p><div style="border-left:3px solid #c9973f;padding:6px 14px;margin:8px 0;white-space:pre-wrap">${escHTML(last.plan)}</div>` : ""}<p><a href="${SITE}/admin" style="color:#8a5f1d;font-weight:bold">Open your coach page</a></p>`);
  }
  await env.DB.prepare("UPDATE master_classes SET status = 'canceled' WHERE status = 'proposed' AND date < ?").bind(addDays(date, 1)).run().catch(() => {});
  const mcs = (await env.DB.prepare("SELECT m.*, (SELECT COUNT(*) FROM master_rsvps r WHERE r.class_id = m.id) AS going FROM master_classes m WHERE m.status = 'planned' AND m.date <= ?").bind(addDays(date, 1)).all()).results;
  for (const m of mcs) {
    const left = minutesUntil(m.date, m.time);
    if (m.going === 0 && left <= 60) { await env.DB.prepare("UPDATE master_classes SET status = 'canceled' WHERE id = ?").bind(m.id).run(); n++; }
    else if (left < -m.len) await env.DB.prepare("UPDATE master_classes SET status = 'done' WHERE id = ?").bind(m.id).run();
  }
  return n;
}

const puzzleStats = (u) => ({ rating: u.puzzle_rating || 800, solved: u.puzzles_solved || 0, streak: u.puzzle_streak || 0, best: u.puzzle_best || 0 });

/* ---------------- Google sign-in ---------------- */
// Needs the secrets GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from a Google Cloud OAuth client (Web application)
// whose redirect URI is <site>/api/auth/google/callback. Accounts live only in this site's database.
const googleURLs = (env) => ({
  auth: env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth",
  token: env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
  info: env.GOOGLE_USERINFO_URL || "https://openidconnect.googleapis.com/v1/userinfo",
});
const safeNext = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") && /^[A-Za-z0-9_\-./?=&%#]*$/.test(n) ? n : "/account");
const redirect = (to, cookies = []) => { const h = new Headers({ location: to, "cache-control": "no-store" }); cookies.forEach((c) => h.append("set-cookie", c)); return new Response(null, { status: 302, headers: h }); };
const GSTATE = "rf_gstate";
async function googleStart(req, env, url) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect("/login?google=off");
  const state = randHex(16), next = safeNext(url.searchParams.get("next") || "");
  const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + "/api/auth/google/callback", response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
  return redirect(googleURLs(env).auth + "?" + q, [`${GSTATE}=${state}.${encodeURIComponent(next)}; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax; Max-Age=600`]);
}
async function googleCallback(req, env, url) {
  const clear = `${GSTATE}=; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  const fail = (why) => redirect("/login?google=" + why, [clear]);
  const saved = cookie(req, GSTATE) || "", dot = saved.indexOf(".");
  const state = dot > 0 ? saved.slice(0, dot) : "", next = safeNext(decodeURIComponent(saved.slice(dot + 1)));
  if (!state || !safeEqual(state, url.searchParams.get("state"))) return fail("expired");
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return fail("canceled");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail("off");
  const G = googleURLs(env);
  const tr = await fetch(G.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + "/api/auth/google/callback", grant_type: "authorization_code" }) });
  const tok = await tr.json().catch(() => ({}));
  if (!tr.ok || !tok.access_token) return fail("error");
  const ir = await fetch(G.info, { headers: { authorization: "Bearer " + tok.access_token } });
  const info = await ir.json().catch(() => ({}));
  const email = cleanEmail(info.email);
  if (!ir.ok || !info.sub || !validEmail(email) || !(info.email_verified === true || info.email_verified === "true")) return fail("unverified");
  if (await isBanned(env, email)) return fail("closed");
  let u = (await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(String(info.sub)).first()) || (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first());
  if (u) await env.DB.prepare("UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL").bind(String(info.sub), u.id).run();
  else {
    const name = String(info.name || info.given_name || email.split("@")[0]).trim().slice(0, 80);
    // no password: this account signs in with Google (an empty hash never matches a typed password)
    const r = await env.DB.prepare("INSERT INTO users (email, name, pass_hash, salt, created_at, google_sub) VALUES (?, ?, '', '', ?, ?)").bind(email, name, nowISO(), String(info.sub)).run();
    u = { id: r.meta.last_row_id };
  }
  return redirect(next, [clear, await startSession(env, u.id)]);
}

/* ---------------- router ---------------- */
/* ---------- online classroom ---------- */
// students can join from 15 minutes before the start until 30 minutes after the end
const joinWindow = (date, time, len) => { const m = minutesUntil(date, time); return { open: m <= 15 && m >= -(len + 30), mins: m }; };
async function coachToken(env, room, exp) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.ADMIN_KEY || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode("coach|" + room + "|" + exp)));
}
async function classInfo(env, room) {
  const mb = /^b(\d+)$/.exec(room), mm = /^m(\d+)$/.exec(room);
  if (mb) {
    const b = await env.DB.prepare("SELECT b.*, u.name, t.name AS tname FROM bookings b JOIN users u ON u.id = b.user_id LEFT JOIN teachers t ON t.user_id = b.teacher_id WHERE b.id = ?").bind(+mb[1]).first();
    if (!b) return null;
    const len = b.len === 60 ? "1 hour" : "30 minute";
    // the family sees the coach name, the coach sees the student name
    return { kind: "lesson", title: `${len} lesson with ${b.tname || "your coach"}`, coachTitle: `${len} lesson with ${b.student_name || b.name}`, date: b.date, time: b.time, len: b.len, owner: b.user_id, teacher: b.teacher_id || null, ok: ["confirmed", "paid"].includes(b.status), status: b.status, booking: b.id };
  }
  if (mm) {
    const c = await env.DB.prepare("SELECT * FROM master_classes WHERE id = ?").bind(+mm[1]).first();
    if (!c) return null;
    return { kind: "master", title: "Master class: " + c.title, date: c.date, time: c.time, len: c.len, owner: null, ok: c.status === "planned", status: c.status };
  }
  return null;
}
// who may enter: the coach (with a signed coach link), the student of that lesson, Master members for a master class
async function settleMaster(env, url, id) {
  const m = await env.DB.prepare("SELECT * FROM master_classes WHERE id = ?").bind(id).first();
  if (!m || m.status !== "proposed") return { planned: m && m.status === "planned" };
  const ok = String(m.agreed || "").split(",").filter(Boolean).map(Number);
  const all = (await env.DB.prepare("SELECT user_id FROM teachers WHERE active = 1").all()).results.map((t) => t.user_id);
  if (all.some((t) => !ok.includes(t))) return { planned: false, waiting: all.length - all.filter((t) => ok.includes(t)).length };
  await env.DB.prepare("UPDATE master_classes SET status = 'planned' WHERE id = ?").bind(id).run();
  const members = (await env.DB.prepare("SELECT name, email FROM users WHERE plan = 'master' AND plan_until >= ?").bind(nowCT().date).all()).results;
  let sent = 0;
  for (const x of members) if (await mail(env, x.email, `Master class: ${m.title}`, `<p>Hi ${escHTML(x.name)},</p><p>Your complimentary master class <b>${escHTML(m.title)}</b> is on ${niceDay(m.date)} at ${niceTime(m.time)} Central Time (${m.len} minutes), taught by both coaches.</p>${m.details ? `<p>${escHTML(m.details)}</p>` : ""}<p>Tap "I'm coming" on your account page so the coaches know: <a href="${url.origin}/account">${url.origin}/account</a>. If nobody signs up, the class is canceled.</p>`)) sent++;
  return { planned: true, members: members.length, sent };
}
function safeLinks(raw) { try { const a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a.filter((l) => l && /^https:\/\//i.test(l.url)).slice(0, 8) : []; } catch (e) { return []; } }
async function teacherOf(env, user) {
  if (!user) return null;
  return await env.DB.prepare("SELECT * FROM teachers WHERE user_id = ? AND active = 1").bind(user.id).first();
}
// the practice plan after a lesson: the family sees it on their account and gets it by email the first time
// the class board's moves, numbered from where they start ("1. e4 e5 2. Nf3"), or "" if none were saved
function boardText(raw) {
  let j; try { j = JSON.parse(raw || "null"); } catch (e) { return ""; }
  if (!j || !Array.isArray(j.moves) || !j.moves.length) return "";
  const f = String(j.start || "x w - - 0 1").split(" "); let n = +f[5] || 1, white = f[1] !== "b", out = "";
  j.moves.slice(0, 120).forEach((m, k) => { if (white) out += n + ". "; else if (k === 0) out += n + "... "; out += m + " "; if (!white) n++; white = !white; });
  return out.trim() + (j.moves.length > 120 ? " ..." : "");
}
async function savePlan(env, b, text) {
  if (!["confirmed", "paid", "done"].includes(b.status)) return { error: "A plan can be added to an accepted lesson." };
  const plan = String(text || "").replace(/\r/g, "").trim().slice(0, 1500);
  await env.DB.prepare("UPDATE bookings SET plan = ? WHERE id = ?").bind(plan || null, b.id).run();
  const u = plan && !b.plan ? await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(b.user_id).first() : null;
  const T = b.teacher_id ? await env.DB.prepare("SELECT name FROM teachers WHERE user_id = ?").bind(b.teacher_id).first() : null;
  if (u) await mail(env, u.email, "Your practice plan from the lesson", `<p>Hi ${escHTML(b.parent_name || u.name)},</p><p>${T ? escHTML(T.name) : "The coach"} wrote a practice plan${b.student_name ? ` for <b>${escHTML(b.student_name)}</b>` : ""} after the ${lessonText(b)}:</p><div style="border-left:3px solid #c9973f;padding:6px 14px;margin:12px 0;white-space:pre-wrap">${escHTML(plan)}</div>${boardText(b.board) ? `<p>The moves from the board in class:<br><span style="color:#555">${escHTML(boardText(b.board))}</span><br>You can replay them on your account.</p>` : ""}<p><a href="${SITE}/account" style="color:#8a5f1d;font-weight:bold">See it on your account</a></p>`);
  return { ok: true, plan };
}
async function classWho(req, env, url, user) {
  const room = String(url.searchParams.get("room") || ""), info = await classInfo(env, room);
  if (!info) return { error: "This class does not exist.", status: 404 };
  const t = url.searchParams.get("t") || "", e = +url.searchParams.get("e") || 0;
  if (t && env.ADMIN_KEY && e > Date.now() && safeEqual(t, await coachToken(env, room, e))) return { room, info, who: { uid: "coach", name: "Coach", role: "coach", room } };
  if (!user) return { error: "Please log in first.", status: 401 };
  const tch = await teacherOf(env, user); // teacher accounts run the class (any time)
  if (tch) {
    const theirs = info.kind === "master" ? true : info.teacher ? info.teacher === tch.user_id : !!tch.owner;
    if (!theirs) return { error: "This class belongs to another coach.", status: 403 };
    return { room, info, who: { uid: tch.owner ? "coach" : "coach-" + tch.user_id, name: tch.name, role: "coach", room } };
  }
  if (!info.ok) return { error: info.status === "requested" ? "The coach has not accepted this lesson yet." : "This class is not happening.", status: 403 };
  if (info.kind === "lesson" && info.owner !== user.id) return { error: "This is not your class.", status: 403 };
  if (info.kind === "master" && !(planActive(user) && user.plan === "master")) return { error: "Master classes are for Master members.", status: 403 };
  const w = joinWindow(info.date, info.time, info.len);
  if (!w.open) return { error: w.mins > 15 ? "The class opens 15 minutes before it starts." : "This class has finished.", status: 403, info };
  return { room, info, who: { uid: String(user.id), name: user.name, role: "student", room, booking: info.booking || null } };
}
// pick puzzles near a rating, for quizzes and homework
function pickPuzzles(count, rating, kind) {
  const all = PUZZLES.map((x, i) => [x, i]).filter(([x]) => (kind === "mate" ? x.mate : kind === "win" ? x.win : true));
  let pool = [];
  for (const w of [150, 300, 500, 5000]) { pool = all.filter(([x]) => Math.abs((x.r || 1200) - rating) <= w); if (pool.length >= count * 2 || w === 5000) break; }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, count).sort((a, b) => (a[0].r || 0) - (b[0].r || 0)).map(([, i]) => i);
}
const puzzleItem = (i) => { const x = PUZZLES[i], side = x.fen.split(" ")[1] === "w" ? "White" : "Black"; return { fen: x.fen, line: x.line, mate: x.mate || 0, answers: x.answers || [], rating: x.r || 1200, task: x.mate ? side + " to move. Checkmate in " + ["one", "two", "three", "four"][x.mate - 1] + "." : side + " to move and win material." }; };

/* ---------------- maintenance ----------------
   MAINTENANCE = "1" (wrangler.toml) shows the maintenance page to everyone except:
   coaches signed in, and browsers holding a pass. A pass comes from entering the ADMIN_KEY at
   /__owner/vidishistuff and lasts until the owner takes every pass back (or changes ADMIN_KEY). */
const PASS = "rf_pass";
const OPEN_IN_MAINTENANCE = /^\/reset(\.html)?$|^\/(__owner\/|__teacher\/|api\/(owner\/pass|teacher\/login|me|logout|reset|stripe\/webhook|auth\/google)(?=\/|$))|\.(css|js|svg|png|jpe?g|webp|ico|woff2?|txt|xml|webmanifest)$/;
async function hasPass(req, env) {
  const t = cookie(req, PASS);
  if (!t || !/^[a-f0-9]{64}$/.test(t) || !env.ADMIN_KEY) return false;
  const row = await env.DB.prepare("SELECT key_hash FROM site_passes WHERE token = ?").bind(t).first();
  return !!row && row.key_hash === (await sha("pass:" + env.ADMIN_KEY));
}
async function maintenanceGate(req, env, url) {
  const p = url.pathname;
  if (OPEN_IN_MAINTENANCE.test(p)) return null;
  if (env.ADMIN_KEY && safeEqual(req.headers.get("x-admin-key"), env.ADMIN_KEY)) return null;
  if (await hasPass(req, env)) return null;
  if (await teacherOf(env, await currentUser(req, env))) return null;
  if (p.startsWith("/api/")) return err("Royal Fork Chess Coaching is closed for a short while to make it better. Please come back soon.", 503, { maintenance: true });
  const page = await env.ASSETS.fetch(new Request(url.origin + "/maintenance"));
  return new Response(page.body, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "3600" } });
}

// safe defaults on every response: no MIME sniffing, no framing by other sites, camera and mic only for this site, HTTPS only
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "content-security-policy": "frame-ancestors 'self'",
  "permissions-policy": "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(self)",
  "strict-transport-security": "max-age=31536000",
};
function secure(res) {
  if (!res || res.status === 101 || res.webSocket) return res; // classroom websockets pass through untouched
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}
export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(sweep(env)); },
  async fetch(req, env) { return secure(await handle(req, env)); },
};
async function handle(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (env.MAINTENANCE === "1") { const closed = await maintenanceGate(req, env, url); if (closed) return closed; }
    if (!p.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      if (req.method === "POST" && p !== "/api/stripe/webhook") {
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== url.host) return err("Bad origin", 403);
        if (!(req.headers.get("content-type") || "").includes("application/json")) return err("Expected JSON", 415);
      }
      const body = req.method === "POST" && p !== "/api/stripe/webhook" ? await req.json().catch(() => ({})) : {};
      const user = await currentUser(req, env);
      const need = () => { if (!user) throw Object.assign(new Error("Please log in first."), { status: 401 }); return user; };
      const route = `${req.method} ${p}`;
      /* ----- classroom ----- */
      if (route === "GET /api/class/ws") {
        const r = await classWho(req, env, url, user);
        if (r.error) return new Response(r.error, { status: r.status });
        const stub = env.ROOMS.get(env.ROOMS.idFromName(r.room));
        const h = new Headers(req.headers); h.set("x-who", JSON.stringify(r.who));
        return stub.fetch(new Request(req.url, { headers: h }));
      }
      if (route === "GET /api/class/status") { // is the class started (the coach is in)?
        const r = await classWho(req, env, url, user);
        if (r.error) return err(r.error, r.status);
        const stub = env.ROOMS.get(env.ROOMS.idFromName(r.room));
        const res = await stub.fetch(new Request("https://room/status", { headers: { "x-who": JSON.stringify(r.who) } }));
        return json(await res.json());
      }
      if (route === "GET /api/class/lesson" || route === "POST /api/class/plan" || route === "POST /api/class/notes") { // the coach, inside a lesson
        const r = await classWho(req, env, url, user);
        if (r.error) return err(r.error, r.status);
        const mb = /^b(\d+)$/.exec(r.room);
        if (r.who.role !== "coach" || !mb) return err("Only the coach can do this.", 403);
        const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(+mb[1]).first();
        if (route === "POST /api/class/plan") { const p = await savePlan(env, b, body.plan); return p.error ? err(p.error) : json(p); }
        if (route === "POST /api/class/notes") { await env.DB.prepare("UPDATE users SET coach_notes = ? WHERE id = ?").bind(String(body.notes || "").slice(0, 4000) || null, b.user_id).run(); return json({ ok: true }); }
        const last = await env.DB.prepare("SELECT plan, date FROM bookings WHERE user_id = ? AND plan IS NOT NULL AND id != ? AND date <= ? ORDER BY date DESC, time DESC LIMIT 1").bind(b.user_id, b.id, b.date).first();
        const done = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status = 'done'").bind(b.user_id).first();
        const u = await env.DB.prepare("SELECT name, puzzle_rating, pvp_rating, coach_notes FROM users WHERE id = ?").bind(b.user_id).first();
        const games = (await env.DB.prepare("SELECT white_id, white_name, black_name, tc, result, reason, moves, ended_at FROM games WHERE (white_id = ? OR black_id = ?) AND moves != '' ORDER BY ended_at DESC LIMIT 5").bind(b.user_id, b.user_id).all()).results
          .map((g) => ({ white: g.white_name, black: g.black_name, tc: g.tc, result: g.result, reason: g.reason, moves: g.moves, at: g.ended_at, color: g.white_id === b.user_id ? "w" : "b" }));
        const botGames = (await env.DB.prepare("SELECT bot, color, result, moves, ended_at FROM bot_games WHERE user_id = ? ORDER BY id DESC LIMIT 5").bind(b.user_id).all()).results;
        const homework = (await env.DB.prepare("SELECT title, total, score, done_at, created_at, due FROM assignments WHERE user_id = ? ORDER BY created_at DESC LIMIT 3").bind(b.user_id).all()).results;
        const lastB = await env.DB.prepare("SELECT board, date FROM bookings WHERE user_id = ? AND id != ? AND board IS NOT NULL AND date <= ? ORDER BY date DESC, time DESC LIMIT 1").bind(b.user_id, b.id, b.date).first();
        return json({ games, botGames, homework, lastBoard: lastB ? { board: lastB.board, date: lastB.date } : null, coachNotes: (u && u.coach_notes) || "", student: b.student_name || (u && u.name), age: b.student_age, level: b.level, notes: b.notes || "", plan: b.plan || "", lastPlan: last ? last.plan : "", lastDate: last ? last.date : null, lessonsDone: done.n, puzzleRating: u && u.puzzle_rating, gameRating: u && u.pvp_rating, status: b.status });
      }
      if (route === "GET /api/class/info") {
        const r = await classWho(req, env, url, user);
        if (r.error) return err(r.error, r.status, r.info ? { date: r.info.date, time: r.info.time, title: r.info.title } : {});
        return json({ room: r.room, role: r.who.role, name: r.who.name, title: r.who.role === "coach" && r.info.coachTitle ? r.info.coachTitle : r.info.title, date: r.info.date, time: r.info.time, len: r.info.len });
      }
      if (route === "GET /api/class/puzzles") { // the coach picks quiz puzzles from inside the class
        const r = await classWho(req, env, url, user);
        if (r.error || r.who.role !== "coach") return err("Coach only.", 403);
        const ids = pickPuzzles(Math.max(1, Math.min(20, +url.searchParams.get("count") || 5)), +url.searchParams.get("rating") || 1000, url.searchParams.get("kind"));
        return json({ items: ids.map(puzzleItem) });
      }
      if (route === "GET /api/class/ice") {
        // STUN always; TURN (for strict networks) when the owner adds a Cloudflare TURN key
        const ice = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
        if (env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) {
          try {
            const tr = await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/" + env.TURN_KEY_ID + "/credentials/generate-ice-servers", { method: "POST", headers: { authorization: "Bearer " + env.TURN_KEY_API_TOKEN, "content-type": "application/json" }, body: JSON.stringify({ ttl: 14400 }) });
            const tj = await tr.json(); const list = Array.isArray(tj.iceServers) ? tj.iceServers : tj.iceServers ? [tj.iceServers] : [];
            ice.push(...list.filter((x) => x && x.urls));
          } catch (e) {}
        }
        return json({ iceServers: ice });
      }
      /* ----- homework the coach assigns ----- */
      if (route === "GET /api/assignments") {
        const u = need();
        const rows = (await env.DB.prepare("SELECT id, title, note, total, score, done_at, due, created_at, progress FROM assignments WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(u.id).all()).results;
        const quizzes = (await env.DB.prepare("SELECT title, score, total, at FROM quiz_results WHERE user_id = ? ORDER BY id DESC LIMIT 10").bind(u.id).all()).results;
        return json({ assignments: rows.map((r) => { let p = {}; try { p = JSON.parse(r.progress || "{}"); } catch (e) {} return { id: r.id, title: r.title, note: r.note, total: r.total, score: r.score, done: !!r.done_at, due: r.due, answered: Object.keys(p).length }; }), quizzes });
      }
      const am = /^\/api\/assignment\/(\d+)$/.exec(p);
      if (am && req.method === "GET") {
        const u = need(), a = await env.DB.prepare("SELECT * FROM assignments WHERE id = ? AND user_id = ?").bind(+am[1], u.id).first();
        if (!a) return err("Homework not found.", 404);
        let ids = [], prog = {}; try { ids = JSON.parse(a.items); prog = JSON.parse(a.progress || "{}"); } catch (e) {}
        return json({ id: a.id, title: a.title, note: a.note, items: ids.map(puzzleItem), progress: prog, score: a.score, done: !!a.done_at });
      }
      if (am && req.method === "POST") {
        const u = need(), a = await env.DB.prepare("SELECT * FROM assignments WHERE id = ? AND user_id = ?").bind(+am[1], u.id).first();
        if (!a) return err("Homework not found.", 404);
        let ids = [], prog = {}; try { ids = JSON.parse(a.items); prog = JSON.parse(a.progress || "{}"); } catch (e) {}
        const i = +body.i; if (!(i >= 0 && i < ids.length)) return err("Unknown puzzle.");
        if (i in prog) return json({ ok: false, progress: prog }); // one answer per puzzle
        prog[i] = body.ok === true;
        const answered = Object.keys(prog).length, score = Object.values(prog).filter(Boolean).length, done = answered >= ids.length;
        await env.DB.prepare("UPDATE assignments SET progress = ?, score = ?, done_at = ? WHERE id = ?").bind(JSON.stringify(prog), score, done ? nowISO() : null, a.id).run();
        return json({ ok: true, progress: prog, score, done });
      }

      // everything except the home page needs an account: lesson times and courses too
      if (route === "GET /api/slots" || route === "GET /api/courses" || route.startsWith("GET /api/course/")) need();

      /* ----- Google sign-in (Royal Fork's own Google app and accounts) ----- */
      // Google only knows the royalfork address, so sign-in always starts there
      if (url.hostname === "royalefork.thebluedragonstriker.workers.dev" && route.startsWith("GET /api/auth/google")) return Response.redirect("https://royalfork.thebluedragonstriker.workers.dev" + url.pathname + url.search, 302);
      if (route === "GET /api/auth/google") return googleStart(req, env, url);
      if (route === "GET /api/auth/google/callback") return googleCallback(req, env, url);

      /* ----- accounts ----- */
      if (route === "GET /api/me") {
        if (!user) return json({ user: null, stripe: !!env.STRIPE_SECRET_KEY, google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
        const day = nowCT().date, log = await env.DB.prepare("SELECT count FROM puzzle_log WHERE user_id = ? AND day = ?").bind(user.id, day).first();
        const owned = (await env.DB.prepare("SELECT course FROM courses_owned WHERE user_id = ?").bind(user.id).all()).results.map((r) => r.course);
        const pu = publicUser(user), lim = planActive(user) ? PLANS[user.plan].puzzlesPerDay : FREE_PUZZLES;
        const tch = await teacherOf(env, user);
        return json({ user: pu, teacher: tch ? { name: tch.name, title: tch.title } : null, stripe: !!env.STRIPE_SECRET_KEY, google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), puzzlesToday: log ? log.count : 0, puzzleLimit: lim === Infinity ? null : lim, courses: owned });
      }
      if (route === "POST /api/signup") {
        const name = String(body.name || "").trim().slice(0, 80), email = cleanEmail(body.email), pass = String(body.password || "");
        if (await isBanned(env, email)) return err(BANNED, 403);
        if (!name) return err("Please enter the student's name.");
        const age = Math.floor(+body.age || 0);
        if (!(age >= 1)) return err("Please enter the student's age.");
        if (age < 6) return err("Students need to be 6 years old or older.");
        if (age > 120) return err("Please check the student's age.");
        if (!validEmail(email)) return err("Please enter a valid email.");
        if (pass.length < 8) return err("Your password needs at least 8 characters.");
        if (!body.agree) return err("Please agree to the Terms of Service.");
        if (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first()) return err("An account with that email already exists. Try logging in.");
        { const c = await needCode(env, email, "signup", body.code); if (c) return c; }
        const salt = randHex(16), hash = await hashPass(pass, salt);
        const r = await env.DB.prepare("INSERT INTO users (email, name, pass_hash, salt, created_at, age) VALUES (?, ?, ?, ?, ?, ?)").bind(email, name, hash, salt, nowISO(), age).run();
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, r.meta.last_row_id) });
      }
      if (route === "POST /api/login") {
        const email = cleanEmail(body.email), pass = String(body.password || "");
        const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(email, Date.now() - 15 * 60 * 1000).first();
        if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
        if (await isBanned(env, email)) return err(BANNED, 403);
        const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        if (u && !u.pass_hash) return err("This account signs in with Google. Use Continue with Google.", 401);
        const ok = u && safeEqual(await hashPass(pass, u.salt), u.pass_hash);
        if (!ok) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(email, Date.now()).run(); return err("That email and password do not match.", 401); }
        await env.DB.prepare("DELETE FROM login_fails WHERE email = ?").bind(email).run();
        { const c = await needCode(env, email, "login", body.code); if (c) return c; }
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, u.id) });
      }
      // the owner's page (/__owner/vidishistuff): the ADMIN_KEY gives this browser a pass for good
      if (route === "POST /api/owner/pass") {
        const ip = "o:" + (req.headers.get("cf-connecting-ip") || "x");
        const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(ip, Date.now() - 15 * 60 * 1000).first();
        if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
        if (!env.ADMIN_KEY) return err("The admin key has not been set yet.", 503);
        if (!safeEqual(String(body.key || ""), env.ADMIN_KEY)) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(ip, Date.now()).run(); return err("That is not the right key.", 401); }
        await env.DB.prepare("DELETE FROM login_fails WHERE email = ?").bind(ip).run();
        const t = randHex(32);
        await env.DB.prepare("INSERT INTO site_passes (token, key_hash, created_at) VALUES (?, ?, ?)").bind(t, await sha("pass:" + env.ADMIN_KEY), nowISO()).run();
        return json({ ok: true }, 200, { "set-cookie": `${PASS}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=315360000` });
      }
      if (route === "GET /api/owner/pass") return json({ pass: await hasPass(req, env), maintenance: env.MAINTENANCE === "1" });
      // forgot password: new password + the code sent to the email (only once email works)
      if (route === "POST /api/reset") {
        const email = cleanEmail(body.email), pass = String(body.password || "");
        if (!validEmail(email)) return err("Please enter a valid email.");
        if (pass.length < 8) return err("Your new password needs at least 8 characters.");
        if (await isBanned(env, email)) return err(BANNED, 403);
        if (!env.RESEND_API_KEY && !env.TEST_EMAIL_CODE) return err("Resetting a password by email is not switched on yet. Please ask your coach for help.", 503);
        const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        // no account: answer the same way, so this can't be used to find out who has one
        if (!u) return body.code ? err("That code is not right. Check the email and try again.", 401, { needCode: true }) : json({ needCode: true, sentTo: email });
        { const c = await needCode(env, email, "reset", body.code); if (c) return c; }
        const salt = randHex(16), hash = await hashPass(pass, salt);
        await env.DB.prepare("UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, u.id).run();
        await env.DB.prepare("UPDATE teachers SET start_pw = 0 WHERE user_id = ?").bind(u.id).run();
        await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run();
        await env.DB.prepare("DELETE FROM login_fails WHERE email IN (?, ?)").bind(email, "t:" + email).run();
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, u.id) });
      }
      if (route === "POST /api/account/password") { // change the password while signed in (Google accounts can add one)
        const u = need(), next = String(body.next || "");
        if (u.pass_hash) {
          const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(u.email, Date.now() - 15 * 60 * 1000).first();
          if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
          if (!safeEqual(await hashPass(String(body.current || ""), u.salt), u.pass_hash)) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(u.email, Date.now()).run(); return err("Your current password is not right.", 401); }
        }
        if (next.length < 8) return err("Your new password needs at least 8 characters.");
        const salt = randHex(16), hash = await hashPass(next, salt);
        await env.DB.prepare("UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, u.id).run();
        await env.DB.prepare("UPDATE teachers SET start_pw = 0 WHERE user_id = ?").bind(u.id).run(); // a coach is off the starting password too
        await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id).run(); // signs out every other device
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, u.id) });
      }
      if (route === "POST /api/teacher/login") {
        const email = cleanEmail(body.email), pass = String(body.password || ""), key = "t:" + email;
        const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(key, Date.now() - 15 * 60 * 1000).first();
        if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
        const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        const T = u ? await env.DB.prepare("SELECT * FROM teachers WHERE user_id = ? AND active = 1").bind(u.id).first() : null;
        let ok = false;
        if (T && T.start_pw && env.TEACHER_START_PASSWORD && safeEqual(pass, env.TEACHER_START_PASSWORD)) ok = true;
        else if (T && !T.start_pw && u.pass_hash && u.salt) ok = safeEqual(await hashPass(pass, u.salt), u.pass_hash);
        if (!ok) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(key, Date.now()).run(); return err(T && T.start_pw && !env.TEACHER_START_PASSWORD ? "Teacher sign-in is not switched on yet: the starting password has not been set." : "That email and password do not match a teacher account.", 401); }
        await env.DB.prepare("DELETE FROM login_fails WHERE email = ?").bind(key).run();
        { const c = await needCode(env, email, "teacher", body.code); if (c) return c; }
        return json({ ok: true, startPw: !!T.start_pw }, 200, { "set-cookie": await startSession(env, u.id) });
      }
      if (route === "POST /api/logout") {
        const t = cookie(req, "rf_session"); if (t) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(t).run();
        return json({ ok: true }, 200, { "set-cookie": "rf_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
      }
      if (route === "POST /api/account/delete") { // the family deletes their own account and everything stored with it
        const u = need();
        if (await env.DB.prepare("SELECT 1 FROM teachers WHERE user_id = ?").bind(u.id).first()) return err("Coach accounts are removed by the owner on the coach page.");
        if (u.pass_hash) {
          const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(u.email, Date.now() - 15 * 60 * 1000).first();
          if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
          if (!safeEqual(await hashPass(String(body.password || ""), u.salt), u.pass_hash)) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(u.email, Date.now()).run(); return err("That password is not right.", 401); }
        } else if (String(body.confirm || "").trim().toUpperCase() !== "DELETE") return err("Type DELETE to confirm.");
        if (u.stripe_sub && planActive(u)) return err("Please cancel your membership first, then delete the account.");
        const up = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status IN ('requested','confirmed','paid') AND date >= ?").bind(u.id, nowCT().date).first();
        if (up.n) return err(`You have ${up.n} upcoming lesson${up.n === 1 ? "" : "s"}. Cancel ${up.n === 1 ? "it" : "them"} on this page first, then delete the account.`);
        const del = (t, col = "user_id") => env.DB.prepare(`DELETE FROM ${t} WHERE ${col} = ?`).bind(col === "email" ? u.email : u.id);
        await env.DB.batch([del("sessions"), del("puzzle_log"), del("courses_owned"), del("master_rsvps"), del("assessments"), del("course_progress"), del("quiz_results"), del("assignments"), del("bookings"), env.DB.prepare("DELETE FROM games WHERE white_id = ?1 OR black_id = ?1").bind(u.id), del("bot_games"), del("email_codes", "email"), del("login_fails", "email"), del("users", "id")]);
        return json({ ok: true }, 200, { "set-cookie": "rf_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
      }

      /* ----- booking ----- */
      if (route === "GET /api/slots") {
        const len = url.searchParams.get("len") === "60" ? 60 : 30, T = await pickTeacher(env, url.searchParams.get("teacher"));
        const { days, blocked } = await weekendDays(env, 9, T);
        const busy = await busyFor(env, days[0], days[days.length - 1], T);
        let usage = null;
        if (planActive(user)) { usage = {}; for (const d of days) { const mo = monthKey(d); if (!usage[mo]) usage[mo] = await memberUse(env, user, mo); } }
        return json({
          timezone: "Central Time", prices: LESSON_PRICES, leadHours: LEAD_HOURS,
          plan: planActive(user) ? { id: user.plan, ...PLANS[user.plan], puzzlesPerDay: undefined } : null, usage,
          days: days.map((d) => ({ date: d, booked: busy.some((b) => b.date === d), month: monthKey(d), closed: d in blocked, reason: blocked[d] || "", times: d in blocked ? [] : freeStarts(d, len, busy, env, T) })), teacher: T ? { id: T.user_id, name: T.name, title: T.title || "", days: teacherDays(T), hours: T.hours || env.HOURS || "10:00-18:00" } : null,
        });
      }
      if (route === "POST /api/book") {
        const u = need();
        const len = +body.len === 60 ? 60 : 30, mode = body.mode === "offline" ? "offline" : "online", date = String(body.date || ""), time = String(body.time || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return err("Please pick a day and time.");
        { // one account cannot hold many open days: a few open requests at a time
          const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND date >= ? AND (status = 'requested' OR (status = 'confirmed' AND kind = 'single'))").bind(u.id, nowCT().date).first();
          if (open.n >= MAX_OPEN_REQUESTS) return err(`You already have ${open.n} lessons waiting for the coach or for payment. Once those are answered or paid, you can book more.`);
        }
        // who the lesson is for: the student (6 or older) and a parent to contact
        const studentName = String(body.studentName || "").trim().slice(0, 80), parentName = String(body.parentName || "").trim().slice(0, 80), parentPhone = String(body.parentPhone || "").trim().slice(0, 30), studentAge = Math.floor(+body.studentAge || 0);
        if (!studentName) return err("Please enter the student's name.");
        if (!(studentAge >= 1)) return err("Please enter the student's age.");
        if (studentAge < 6) return err("Lessons are for students 6 years old and up.");
        if (studentAge > 120) return err("Please check the student's age.");
        if (!parentName) return err("Please enter a parent's name.");
        if (!/^\+?[0-9 ().-]{7,25}$/.test(parentPhone) || parentPhone.replace(/\D/g, "").length < 7) return err("Please enter a parent's phone number.");
        const T = await pickTeacher(env, body.teacher, true);
        if (!T && (await env.DB.prepare("SELECT COUNT(*) AS n FROM teachers WHERE active = 1").first()).n) return err("Please choose your coach.");
        const { days, blocked } = await weekendDays(env, 9, T);
        if (!days.includes(date) || date in blocked) return err("That day is not open for lessons with this coach.");
        if (!freeStarts(date, len, await busyFor(env, date, date, T), env, T).includes(time)) return err("Sorry, that day was just booked. Each coach teaches one class a day, so please pick another day.");
        let kind = "single", price = LESSON_PRICES[mode][len];
        if (planActive(u) && fitsPlan(PLANS[u.plan], await memberUse(env, u, monthKey(date)), len, mode)) { kind = "member"; price = 0; }
        if (kind === "single" && mode === "online" && u[`makeup${len}`] > 0) {
          const r = await env.DB.prepare(`UPDATE users SET makeup${len} = makeup${len} - 1 WHERE id = ? AND makeup${len} > 0`).bind(u.id).run();
          if (r.meta.changes) { kind = "makeup"; price = 0; }
        }
        const notes = String(body.notes || "").slice(0, 600), level = String(body.level || "");
        if (!LEVEL_NAMES.includes(level)) return err("Please choose your level, like Intermediate 2. Not sure? Take the assessment first.");
        const teacher = T ? T.user_id : null;
        const r = await env.DB.prepare("INSERT INTO bookings (user_id, date, time, len, mode, kind, price_cents, status, notes, level, teacher_id, student_name, student_age, parent_name, parent_phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?, ?, ?, ?)").bind(u.id, date, time, len, mode, kind, price, notes, level, teacher, studentName, studentAge, parentName, parentPhone, nowISO()).run();
        if (!u.age) await env.DB.prepare("UPDATE users SET age = ? WHERE id = ?").bind(studentAge, u.id).run();
        const b = { id: r.meta.last_row_id, date, time, len, mode, kind };
        const kindTxt = kind === "member" ? "membership class" : kind === "makeup" ? "make-up class" : `single lesson, ${"$" + price / 100}`;
        const coachTo = T ? ((await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(T.user_id).first()) || {}).email || env.COACH_EMAIL : env.COACH_EMAIL;
        await mail(env, coachTo, `New booking: ${studentName}, ${niceDay(date)} ${niceTime(time)}`, `<p><b>${escHTML(studentName)}</b> (age ${studentAge}) booked a ${lessonText(b)}. Parent: ${escHTML(parentName)}, ${escHTML(parentPhone)}. Account: ${escHTML(u.email)}.</p><p>Type: ${kindTxt}.</p>${notes ? `<p>Notes: ${escHTML(notes)}</p>` : ""}<p>Accept or decline it on your coach page: <a href="${url.origin}/admin">${url.origin}/admin</a></p>`);
        // and a receipt for the family, so they know the request went through
        await mail(env, u.email, "We got your lesson request", `<p>Hi ${escHTML(parentName || u.name)},</p><p>Your request for a ${lessonText(b)}${T ? ` with ${escHTML(T.name)}` : ""} for <b>${escHTML(studentName)}</b> is in. The coach will accept it, or let you know if that time does not work.</p>${kind === "single" ? `<p>Once it is accepted, pay $${price / 100} on your account page at least 24 hours before the lesson, or the lesson is canceled.</p>` : ""}<p><a href="${url.origin}/account" style="color:#8a5f1d;font-weight:bold">Open your account</a></p>`);
        return json({ ok: true, id: b.id, kind, price, payBy: kind === "single" ? payBy(date, time) : null });
      }
      if (route === "GET /api/teachers") {
        const rows = (await env.DB.prepare("SELECT user_id AS id, name, title, age, bio, links FROM teachers WHERE active = 1 ORDER BY owner DESC, user_id").all()).results;
        return json({ teachers: rows.map((t) => ({ ...t, title: "", links: safeLinks(t.links) })) }); // titles show only on the coach's own account
      }
      if (route === "GET /api/bookings") {
        const u = need();
        const rows = (await env.DB.prepare("SELECT b.id, b.date, b.time, b.len, b.mode, b.kind, b.price_cents, b.status, b.reason, b.level, b.student_name, b.student_age, b.parent_name, b.parent_phone, b.plan, b.board, b.class_ended, b.notes, b.teacher_id, t.name AS teacher FROM bookings b LEFT JOIN teachers t ON t.user_id = b.teacher_id WHERE b.user_id = ? AND b.date >= ? ORDER BY b.date, b.time").bind(u.id, addDays(nowCT().date, -60)).all()).results;
        return json({ bookings: rows.map((b) => ({ ...b, canCancel: !["canceled", "done"].includes(b.status) && minutesUntil(b.date, b.time) >= 24 * 60, payBy: b.kind === "single" ? payBy(b.date, b.time) : null, canPay: b.kind === "single" && b.status === "confirmed" && minutesUntil(b.date, b.time) > PAY_BY_HOURS * 60, joinable: ["confirmed", "paid"].includes(b.status) && !b.class_ended && joinWindow(b.date, b.time, b.len).open, room: "b" + b.id })) });
      }
      if (route === "POST /api/bookings/note") { // the family's note for the coach, until the lesson starts
        const u = need();
        const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ?").bind(+body.id, u.id).first();
        if (!b || ["canceled", "declined", "done"].includes(b.status)) return err("Booking not found.");
        if (b.class_ended || minutesUntil(b.date, b.time) <= 0) return err("This lesson has already started.");
        const notes = String(body.notes || "").replace(/\r/g, "").trim().slice(0, 500);
        await env.DB.prepare("UPDATE bookings SET notes = ? WHERE id = ?").bind(notes || null, b.id).run();
        return json({ ok: true, notes });
      }
      if (route === "POST /api/bookings/cancel") {
        const u = need();
        const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ?").bind(+body.id, u.id).first();
        if (!b || b.status === "canceled") return err("Booking not found.");
        if (minutesUntil(b.date, b.time) < 24 * 60) return err("Lessons can be canceled online up to 24 hours before. Please message the coach.");
        const res = await cancelBooking(env, b, "Canceled by the student", false, false);
        // tell the coach, so the time is free again in their head too
        const coachTo = b.teacher_id ? ((await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(b.teacher_id).first()) || {}).email || env.COACH_EMAIL : env.COACH_EMAIL;
        await mail(env, coachTo, `Lesson canceled: ${b.student_name || u.name}, ${niceDay(b.date)} ${niceTime(b.time)}`, `<p><b>${escHTML(b.student_name || u.name)}</b> canceled the ${lessonText(b)}. The time is open for booking again.</p>${res.refunded ? "<p>The payment was refunded.</p>" : ""}<p><a href="${url.origin}/admin">Open your coach page</a></p>`);
        return json({ ok: true, ...res });
      }

      /* ----- master classes (complimentary for Master members) ----- */
      if (route === "GET /api/masterclasses") {
        const u = need();
        if (!(planActive(u) && u.plan === "master")) return json({ classes: [] });
        const rows = (await env.DB.prepare("SELECT m.id, m.title, m.date, m.time, m.len, m.details, m.status, (SELECT COUNT(*) FROM master_rsvps r WHERE r.class_id = m.id) AS going, EXISTS(SELECT 1 FROM master_rsvps r WHERE r.class_id = m.id AND r.user_id = ?) AS me FROM master_classes m WHERE m.date >= ? AND m.status != 'proposed' ORDER BY m.date, m.time").bind(u.id, addDays(nowCT().date, -1)).all()).results;
        return json({ classes: rows.map((m) => ({ ...m, joinable: m.status === "planned" && joinWindow(m.date, m.time, m.len).open, room: "m" + m.id })) });
      }
      if (route === "POST /api/masterclasses/rsvp") {
        const u = need();
        if (!(planActive(u) && u.plan === "master")) return err("Master classes are for Master members.", 403);
        const m = await env.DB.prepare("SELECT * FROM master_classes WHERE id = ? AND status = 'planned'").bind(+body.id).first();
        if (!m) return err("That master class is not open.");
        if (body.going) await env.DB.prepare("INSERT OR IGNORE INTO master_rsvps (class_id, user_id, created_at) VALUES (?, ?, ?)").bind(m.id, u.id, nowISO()).run();
        else await env.DB.prepare("DELETE FROM master_rsvps WHERE class_id = ? AND user_id = ?").bind(m.id, u.id).run();
        return json({ ok: true });
      }

      /* ----- payments ----- */
      if (route === "POST /api/checkout") {
        const u = need();
        if (!env.STRIPE_SECRET_KEY) return err("Online payment is not switched on yet. Please message the coach to pay another way.", 503);
        const base = url.origin;
        const common = { customer: u.stripe_customer || undefined, customer_email: u.stripe_customer ? undefined : u.email, client_reference_id: String(u.id) };
        let params;
        if (body.kind === "plan") {
          const P = PLANS[body.item]; if (!P) return err("Unknown plan.");
          if (planActive(u) && u.stripe_sub) return err("You already have a membership. Use Manage billing to change it.");
          params = { ...common, mode: "subscription", success_url: base + "/account?paid=plan", cancel_url: base + "/account",
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: P.price, recurring: { interval: "month" }, product_data: { name: `Royal Fork Chess Coaching ${P.name} membership` } } } },
            metadata: { kind: "plan", item: body.item, user: u.id }, subscription_data: { metadata: { kind: "plan", item: body.item, user: u.id } } };
        } else if (body.kind === "course") {
          const c = COURSES.find((x) => x.id === body.item); if (!c) return err("Unknown course.");
          if (planActive(u) && u.plan === "master") return err("Master includes every course already.");
          let amount = coursePrice(env); if (planActive(u)) amount = Math.round(amount * (1 - PLANS[u.plan].courseDiscount));
          params = { ...common, mode: "payment", success_url: base + "/courses?paid=" + c.id, cancel_url: base + "/courses",
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: amount, product_data: { name: c.title + " (course)" } } } }, metadata: { kind: "course", item: c.id, user: u.id } };
        } else if (body.kind === "lesson") {
          const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ? AND kind = 'single' AND status = 'confirmed'").bind(+body.item, u.id).first();
          if (!b) return err("This lesson is not waiting for payment. The coach accepts it first.");
          const left = minutesUntil(b.date, b.time);
          if (left <= PAY_BY_HOURS * 60) return err("Payment closed 24 hours before the lesson, so this lesson was canceled.");
          params = { ...common, mode: "payment", success_url: base + "/account?paid=lesson", cancel_url: base + "/account",
            expires_at: Math.floor(Date.now() / 1000) + Math.max(30 * 60, Math.min(23 * 3600, (left - PAY_BY_HOURS * 60) * 60)),
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: b.price_cents, product_data: { name: `${b.len} minute ${b.mode === "offline" ? "in-person" : "online"} chess lesson, ${b.date} ${b.time} CT` } } } },
            metadata: { kind: "lesson", item: b.id, user: u.id } };
        } else return err("Unknown item.");
        return json({ url: (await stripe(env, "checkout/sessions", params)).url });
      }
      if (route === "POST /api/portal") {
        const u = need();
        if (!env.STRIPE_SECRET_KEY || !u.stripe_customer) return err("No billing account yet.");
        return json({ url: (await stripe(env, "billing_portal/sessions", { customer: u.stripe_customer, return_url: url.origin + "/account" })).url });
      }
      if (route === "POST /api/stripe/webhook") {
        if (!env.STRIPE_WEBHOOK_SECRET) return err("Not set up", 503);
        const raw = await req.text();
        if (!(await verifyStripe(req, env, raw))) return err("Bad signature", 400);
        const ev = JSON.parse(raw);
        if (await env.DB.prepare("SELECT id FROM stripe_events WHERE id = ?").bind(ev.id).first()) return json({ ok: true });
        await env.DB.prepare("INSERT INTO stripe_events (id, created_at) VALUES (?, ?)").bind(ev.id, nowISO()).run();
        const o = ev.data.object;
        if (ev.type === "checkout.session.completed" && o.payment_status !== "unpaid") {
          const m = o.metadata || {}, uid = +m.user;
          if (o.customer) await env.DB.prepare("UPDATE users SET stripe_customer = ? WHERE id = ?").bind(o.customer, uid).run();
          if (m.kind === "plan" && PLANS[m.item]) await env.DB.prepare("UPDATE users SET plan = ?, plan_until = ?, stripe_sub = ? WHERE id = ?").bind(m.item, addDays(nowCT().date, 32), o.subscription || null, uid).run();
          if (m.kind === "course") await env.DB.prepare("INSERT OR IGNORE INTO courses_owned (user_id, course, created_at) VALUES (?, ?, ?)").bind(uid, m.item, nowISO()).run();
          if (m.kind === "lesson") {
            const r = await env.DB.prepare("UPDATE bookings SET status = 'paid', pay_ref = ? WHERE id = ? AND user_id = ? AND status = 'confirmed'").bind(o.payment_intent || null, +m.item, uid).run();
            if (!r.meta.changes) await refund(env, o.payment_intent); // the lesson was canceled meanwhile: give the money back
          }
        }
        if (ev.type === "invoice.paid" && o.subscription) {
          const end = o.lines?.data?.[0]?.period?.end;
          if (end) await env.DB.prepare("UPDATE users SET plan_until = ? WHERE stripe_sub = ?").bind(addDays(new Date(end * 1000).toISOString().slice(0, 10), 1), o.subscription).run();
        }
        if (ev.type === "customer.subscription.deleted") await env.DB.prepare("UPDATE users SET stripe_sub = NULL WHERE stripe_sub = ?").bind(o.id).run();
        return json({ ok: true });
      }

      /* ----- puzzles and bots: free accounts get FREE_PUZZLES a day and the first FREE_BOTS bots; members get more ----- */
      // puzzle of the day: the same one for everyone today, free with any account
      if (route === "GET /api/daily") {
        need();
        const day = nowCT().date, pool = PUZZLES.map((x, i) => [x, i]).filter(([x]) => (x.r || 1200) >= 900 && (x.r || 1200) <= 1500);
        let h = 0; for (const c of "rf" + day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        const [, i] = (pool.length ? pool : PUZZLES.map((x, k) => [x, k]))[h % (pool.length || PUZZLES.length)];
        return json({ date: day, puzzle: puzzleItem(i) });
      }
      if (route === "GET /api/puzzle") {
        const u = need();
        const P = planActive(u) ? PLANS[u.plan] : { puzzlesPerDay: FREE_PUZZLES }, free = !planActive(u), day = nowCT().date;
        const log = await env.DB.prepare("SELECT count FROM puzzle_log WHERE user_id = ? AND day = ?").bind(u.id, day).first(), used = log ? log.count : 0;
        if (Number.isInteger(u.last_puzzle) && PUZZLES[u.last_puzzle]) return json({ id: u.last_puzzle, puzzle: PUZZLES[u.last_puzzle], used, limit: P.puzzlesPerDay === Infinity ? null : P.puzzlesPerDay, stats: puzzleStats(u), resumed: true });
        if (used >= P.puzzlesPerDay) return err(free ? `You have used your ${P.puzzlesPerDay} free puzzles for today. Come back tomorrow, or join Starter for 25 a day.` : `You have used all ${P.puzzlesPerDay} puzzles for today. Come back tomorrow, or upgrade to Master for unlimited puzzles.`, 429, { limit: true, free });
        await env.DB.prepare("INSERT INTO puzzle_log (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1").bind(u.id, day).run();
        // pick a puzzle near the member's puzzle rating, of the kind they asked for
        const kind = url.searchParams.get("kind"), R = u.puzzle_rating || 800;
        const ofKind = PUZZLES.map((x, i) => [x, i]).filter(([x]) => kind === "mate" ? x.mate : kind === "win" ? x.win : true);
        const all = ofKind.length ? ofKind : PUZZLES.map((x, i) => [x, i]);
        let pool = [];
        for (const w of [150, 300, 500, 5000]) { pool = all.filter(([x, i]) => Math.abs((x.r || 1200) - R) <= w && i !== u.last_puzzle); if (pool.length >= 8 || w === 5000) break; }
        const [pz, id] = pool[Math.floor(Math.random() * pool.length)] || all[0];
        await env.DB.prepare("UPDATE users SET last_puzzle = ? WHERE id = ?").bind(id, u.id).run();
        return json({ id, puzzle: pz, used: used + 1, limit: P.puzzlesPerDay === Infinity ? null : P.puzzlesPerDay, stats: puzzleStats(u) });
      }
      if (route === "POST /api/puzzle/result") {
        const u = need(), id = +body.id;
        // one result per puzzle served, so the rating can't be pumped
        if (!Number.isInteger(id) || id !== u.last_puzzle || !PUZZLES[id]) return json({ ok: false, stats: puzzleStats(u) });
        const R = u.puzzle_rating || 800, pr = PUZZLES[id].r || 1200, ok = body.ok === true;
        const expect = 1 / (1 + 10 ** ((pr - R) / 400)), k = (u.puzzles_solved || 0) + (u.puzzles_failed || 0) < 20 ? 48 : 24;
        const nr = Math.max(100, Math.min(3000, Math.round(R + k * ((ok ? 1 : 0) - expect))));
        const streak = ok ? (u.puzzle_streak || 0) + 1 : 0;
        await env.DB.prepare("UPDATE users SET puzzle_rating = ?, puzzles_solved = puzzles_solved + ?, puzzles_failed = puzzles_failed + ?, puzzle_streak = ?, puzzle_best = MAX(puzzle_best, ?), last_puzzle = NULL WHERE id = ?")
          .bind(nr, ok ? 1 : 0, ok ? 0 : 1, streak, streak, u.id).run();
        return json({ ok: true, change: nr - R, stats: { rating: nr, solved: (u.puzzles_solved || 0) + (ok ? 1 : 0), streak, best: Math.max(u.puzzle_best || 0, streak) } });
      }
      /* ----- members vs members ----- */
      if (p.startsWith("/api/versus/")) {
        const u = need();
        const coach = await env.DB.prepare("SELECT 1 FROM teachers WHERE user_id = ? AND active = 1").bind(u.id).first();
        if (!planActive(u) && !coach) return err("Playing other members is for Starter and Master members.", 403);
        if (u.pvp_off) return err("A coach has turned off games against other members for this account. Please talk to the coach.", 403);
        const parts = String(u.name || "Player").trim().split(/\s+/), who = { uid: u.id, name: parts[0].slice(0, 20) + (parts[1] ? " " + parts[1][0].toUpperCase() + "." : ""), rating: u.pvp_rating || 800, coach: !!coach };
        const fwd = (stub) => { const h = new Headers(req.headers); h.set("x-who", JSON.stringify(who)); return stub.fetch(new Request(req.url, { headers: h })); };
        if (route === "GET /api/versus/lobby") return fwd(env.LOBBY.get(env.LOBBY.idFromName("main")));
        if (route === "GET /api/versus/ws") {
          const g = url.searchParams.get("g") || "";
          if (!/^[a-f0-9]{12}$/.test(g)) return new Response("No such game", { status: 404 });
          return fwd(env.MATCHES.get(env.MATCHES.idFromName(g)));
        }
        if (route === "POST /api/versus/invite") {
          if (!TIME_CONTROLS[body.tc]) return err("Pick a time control.");
          const seat = Math.random() < 0.5;
          return json({ game: await createMatch(env, seat ? who : null, seat ? null : who, body.tc, true) });
        }
        if (route === "GET /api/versus/me") {
          const games = (await env.DB.prepare("SELECT id, white_id, white_name, black_name, tc, result, reason, white_change, black_change, ended_at FROM games WHERE white_id = ? OR black_id = ? ORDER BY ended_at DESC LIMIT 10").bind(u.id, u.id).all()).results;
          const rec = await env.DB.prepare("SELECT SUM(CASE WHEN (result = '1-0' AND white_id = ?) OR (result = '0-1' AND black_id = ?) THEN 1 ELSE 0 END) AS w, SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END) AS d, COUNT(*) AS n FROM games WHERE white_id = ? OR black_id = ?").bind(u.id, u.id, u.id, u.id).first();
          const top = (await env.DB.prepare("SELECT u.id, u.name, u.pvp_rating AS rating, (SELECT COUNT(*) FROM games g WHERE g.white_id = u.id OR g.black_id = u.id) AS n FROM users u WHERE u.pvp_off = 0 AND EXISTS (SELECT 1 FROM games g WHERE g.white_id = u.id OR g.black_id = u.id) ORDER BY u.pvp_rating DESC, n DESC LIMIT 10").all()).results
            .map((x) => { const q = String(x.name || "Player").trim().split(" ").filter(Boolean); return { name: q[0].slice(0, 20) + (q[1] ? " " + q[1][0].toUpperCase() + "." : ""), rating: x.rating, games: x.n, you: x.id === u.id }; });
          const cur = await env.DB.prepare("SELECT id, white_id, white_name, black_name, tc FROM live_games WHERE white_id = ? OR black_id = ? ORDER BY started_at DESC LIMIT 1").bind(u.id, u.id).first().catch(() => null);
          const current = cur && { id: cur.id, opp: cur.white_id === u.id ? cur.black_name : cur.white_name, tc: cur.tc };
          return json({ name: who.name, rating: who.rating, top, current, record: { wins: rec.w || 0, draws: rec.d || 0, losses: (rec.n || 0) - (rec.w || 0) - (rec.d || 0) }, sayings: SAYINGS, timeControls: Object.keys(TIME_CONTROLS),
            games: games.map((x) => { const white = x.white_id === u.id; return { white, opp: white ? x.black_name : x.white_name, tc: x.tc, reason: x.reason, change: white ? x.white_change : x.black_change, at: x.ended_at, out: x.result === "1/2-1/2" ? "draw" : (x.result === "1-0") === white ? "win" : "loss" }; }) });
        }
        return err("Not found", 404);
      }
      if (route === "POST /api/bots/game") { // keep a finished bot game, so the coach can look at it in a lesson (last 20 per student)
        const u = need();
        const BOTN = ["Pawn", "Knight", "Bishop", "Rook", "Queen"], bot = BOTN.includes(body.bot) ? body.bot : null, color = body.color === "b" ? "b" : "w";
        const result = ["won", "lost", "draw", "resigned"].includes(body.result) ? body.result : null;
        const sans = String(body.moves || "").trim().split(/\s+/).filter(Boolean).slice(0, 600);
        if (!bot || !result || sans.length < 4) return err("That game could not be saved.");
        let s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
        for (const t of sans) { const m = Chess.legal(s).find((x) => Chess.san(s, x) === t); if (!m) return err("That game could not be saved."); s = Chess.make(s, m); }
        const prev = await env.DB.prepare("SELECT ended_at FROM bot_games WHERE user_id = ? ORDER BY id DESC LIMIT 1").bind(u.id).first();
        if (prev && Date.now() - Date.parse(prev.ended_at) < 20000) return json({ ok: true, skipped: true }); // one game every 20 seconds at most (free database writes are limited)
        await env.DB.batch([
          env.DB.prepare("INSERT INTO bot_games (user_id, bot, color, result, moves, ended_at) VALUES (?, ?, ?, ?, ?, ?)").bind(u.id, bot, color, result, sans.join(" "), nowISO()),
          env.DB.prepare("DELETE FROM bot_games WHERE user_id = ? AND id NOT IN (SELECT id FROM bot_games WHERE user_id = ? ORDER BY id DESC LIMIT 20)").bind(u.id, u.id),
        ]);
        return json({ ok: true });
      }
      if (route === "GET /api/bots/games") { // your own recent bot games, to replay
        const u = need();
        return json({ games: (await env.DB.prepare("SELECT id, bot, color, result, moves, ended_at FROM bot_games WHERE user_id = ? ORDER BY id DESC LIMIT 10").bind(u.id).all()).results });
      }
      if (route === "GET /api/bots") {
        const u = need();
        return json({ ok: true, allowed: planActive(u) ? 5 : FREE_BOTS });
      }

      /* ----- assessment: saved on the server, once per calendar month ----- */
      if (route === "GET /api/assessment") {
        const u = need(), month = nowCT().date.slice(0, 7);
        const row = await env.DB.prepare("SELECT state, done, level FROM assessments WHERE user_id = ? AND month = ?").bind(u.id, month).first();
        const last = await env.DB.prepare("SELECT level, month FROM assessments WHERE user_id = ? AND done = 1 ORDER BY month DESC LIMIT 1").bind(u.id).first();
        const [y, m] = month.split("-").map(Number), next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
        let state = null; try { state = row && row.state ? JSON.parse(row.state) : null; } catch (e) {}
        return json({ month, state, done: !!(row && row.done), level: row ? row.level : null, last: last ? last.level : null, retakeOn: next });
      }
      if (route === "POST /api/assessment") {
        const u = need(), month = nowCT().date.slice(0, 7), state = JSON.stringify(body.state || {});
        if (state.length > 30000) return err("Too much data.");
        const row = await env.DB.prepare("SELECT done FROM assessments WHERE user_id = ? AND month = ?").bind(u.id, month).first();
        if (row && row.done) return err("You already took the assessment this month. You can take it again next month.", 409);
        const done = body.done === true, level = done && LEVEL_NAMES.includes(body.level) ? body.level : null;
        await env.DB.prepare("INSERT INTO assessments (user_id, month, state, done, level, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, month) DO UPDATE SET state = excluded.state, done = excluded.done, level = excluded.level, updated_at = excluded.updated_at")
          .bind(u.id, month, state, done ? 1 : 0, level, nowISO()).run();
        return json({ ok: true });
      }
      /* ----- course progress, kept with the account ----- */
      if (route === "GET /api/progress") {
        const u = need(), c = String(url.searchParams.get("course") || "");
        const row = await env.DB.prepare("SELECT data FROM course_progress WHERE user_id = ? AND course = ?").bind(u.id, c).first();
        let data = {}; try { data = row ? JSON.parse(row.data) : {}; } catch (e) {}
        return json({ data });
      }
      if (route === "POST /api/progress") {
        const u = need(), c = String(body.course || ""), data = JSON.stringify(body.data || {});
        if (!COURSES.some((x) => x.id === c)) return err("Unknown course.");
        if (data.length > 20000) return err("Too much data.");
        await env.DB.prepare("INSERT INTO course_progress (user_id, course, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, course) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(u.id, c, data, nowISO()).run();
        return json({ ok: true });
      }

      /* ----- courses ----- */
      if (route === "GET /api/courses") {
        const owned = user ? (await env.DB.prepare("SELECT course FROM courses_owned WHERE user_id = ?").bind(user.id).all()).results.map((r) => r.course) : [];
        const master = planActive(user) && user.plan === "master";
        let price = coursePrice(env); if (planActive(user)) price = Math.round(price * (1 - PLANS[user.plan].courseDiscount));
        return json({ loggedIn: !!user, courses: COURSES.map((c) => ({ id: c.id, title: c.title, desc: c.desc, lessons: c.lessons.map((l) => l.title), owned: master || owned.includes(c.id), included: master, price, fullPrice: coursePrice(env),
          puzzles: c.lessons.reduce((a, l) => a + (l.type === "puzzle" ? 1 + (l.drills || []).length : 0), 0), lines: c.lessons.filter((l) => l.type === "opening").length })) });
      }
      const cm = p.match(/^\/api\/course\/([a-z0-9-]+)$/);
      if (cm && req.method === "GET") {
        const c = COURSES.find((x) => x.id === cm[1]);
        if (!c) return err("Course not found.", 404);
        const u = user, ok = u && ((planActive(u) && u.plan === "master") || (await env.DB.prepare("SELECT 1 FROM courses_owned WHERE user_id = ? AND course = ?").bind(u.id, c.id).first()));
        // not bought yet: the first lesson is a free preview, the rest show only their titles
        // the coach's own videos (YouTube links) play in place of the board video
        const vids = {}; for (const r of (await env.DB.prepare("SELECT lesson, yt FROM lesson_videos WHERE course = ?").bind(c.id).all()).results) vids[r.lesson] = r.yt;
        const withVid = (l, i) => (vids[i] ? { ...l, video: vids[i] } : l);
        if (!ok) return json({ preview: true, course: { ...c, lessons: c.lessons.map((l, i) => (i === 0 ? withVid(l, i) : { title: l.title, type: l.type, locked: true })) } });
        return json({ course: { ...c, lessons: c.lessons.map(withVid) } });
      }

      /* ----- coach tools ----- */
      if (p.startsWith("/api/admin/")) {
        const byKey = env.ADMIN_KEY && safeEqual(req.headers.get("x-admin-key"), env.ADMIN_KEY), tch = byKey ? null : await teacherOf(env, user);
        if (!byKey && !tch) return err(user ? "This account is not a teacher account." : "Please sign in with your teacher account.", 401);
        const boss = !!(byKey || (tch && tch.owner)), bossOnly = () => (boss ? null : err("Only the owner can do that.", 403));
        // which bookings are this teacher's: theirs, plus the old ones for the owner; the coach key sees all
        const scope = tch ? ` AND (b.teacher_id = ${+tch.user_id}${tch.owner ? " OR b.teacher_id IS NULL" : ""})` : "";
        const myBooking = async (id) => (await env.DB.prepare(`SELECT b.* FROM bookings b WHERE b.id = ?${scope}`).bind(+id).first());
        if (route === "GET /api/admin/whoami") return json({ teacher: tch ? { id: tch.user_id, name: tch.name, title: tch.title || "", age: tch.age, bio: tch.bio || "", links: safeLinks(tch.links), owner: !!tch.owner, startPw: !!tch.start_pw, days: teacherDays(tch), hours: tch.hours || env.HOURS || "10:00-18:00" } : null, byKey: !!byKey, boss });
        if (route === "POST /api/admin/password") {
          if (!tch) return err("Sign in with your teacher account first.");
          const pw = String(body.password || "");
          if (pw.length < 8) return err("Your new password needs at least 8 characters.");
          if (env.TEACHER_START_PASSWORD && pw === env.TEACHER_START_PASSWORD) return err("Pick a new password, not the starting one.");
          const salt = randHex(16);
          await env.DB.prepare("UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?").bind(await hashPass(pw, salt), salt, tch.user_id).run();
          await env.DB.prepare("UPDATE teachers SET start_pw = 0 WHERE user_id = ?").bind(tch.user_id).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/profile") {
          if (!tch) return err("Sign in with your teacher account first.");
          const links = (Array.isArray(body.links) ? body.links : []).slice(0, 8).map((l) => ({ label: String(l.label || "").trim().slice(0, 40), url: String(l.url || "").trim().slice(0, 300) })).filter((l) => l.label || l.url);
          for (const l of links) if (!/^https:\/\/[^\s"<>]+$/i.test(l.url) || !l.label) return err("Each link needs a name and a full https:// address.");
          await env.DB.prepare("UPDATE teachers SET bio = ?, links = ? WHERE user_id = ?").bind(String(body.bio || "").trim().slice(0, 600), JSON.stringify(links), tch.user_id).run();
          return json({ ok: true, links });
        }
        if (route === "POST /api/admin/availability") {
          if (!tch) return err("Sign in with your teacher account to set your own times.");
          const days = [...new Set((Array.isArray(body.days) ? body.days : []).map(Number).filter((d) => d >= 0 && d <= 6))].sort();
          if (!days.length) return err("Pick at least one day.");
          const m = /^(\d\d):(\d\d)-(\d\d):(\d\d)$/.exec(String(body.hours || ""));
          const a = m ? +m[1] * 60 + +m[2] : -1, z = m ? +m[3] * 60 + +m[4] : -1;
          if (!m || a % 30 || z % 30 || a < 6 * 60 || z > 22 * 60 || z - a < 60) return err("Pick a start and end time on the hour or half hour, at least an hour apart, between 6 AM and 10 PM.");
          await env.DB.prepare("UPDATE teachers SET days = ?, hours = ? WHERE user_id = ?").bind(days.join(""), String(body.hours), tch.user_id).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/class-token") {
          const room = String(body.room || ""); if (!/^[bm]\d+$/.test(room) || !(await classInfo(env, room))) return err("Unknown class.");
          const e = Date.now() + 6 * 3600e3;
          return json({ room, e, t: await coachToken(env, room, e) });
        }
        if (route === "GET /api/admin/lesson-videos") { const no = bossOnly(); if (no) return no;
          const rows = (await env.DB.prepare("SELECT course, lesson, yt FROM lesson_videos ORDER BY course, lesson").all()).results;
          return json({ courses: COURSES.map((c) => ({ id: c.id, title: c.title, lessons: c.lessons.map((l) => l.title) })), videos: rows });
        }
        if (route === "POST /api/admin/lesson-video") { const no = bossOnly(); if (no) return no;
          const c = COURSES.find((x) => x.id === String(body.course || "")); if (!c) return err("Pick a course.");
          const i = Math.floor(+body.lesson); if (!(i >= 0 && i < c.lessons.length)) return err("Pick a lesson.");
          const link = String(body.url || "").trim();
          if (!link) { await env.DB.prepare("DELETE FROM lesson_videos WHERE course = ? AND lesson = ?").bind(c.id, i).run(); return json({ ok: true, removed: true }); }
          const m = link.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/);
          if (!m) return err("Paste a YouTube link, like https://youtu.be/abc123XYZ_0. Unlisted videos work.");
          await env.DB.prepare("INSERT INTO lesson_videos (course, lesson, yt, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(course, lesson) DO UPDATE SET yt = excluded.yt, updated_at = excluded.updated_at").bind(c.id, i, m[1], nowISO()).run();
          return json({ ok: true, yt: m[1] });
        }
        if (route === "POST /api/admin/assign") {
          const em = cleanEmail(body.email), u = await env.DB.prepare("SELECT id, name, puzzle_rating FROM users WHERE email = ?").bind(em).first();
          if (!u) return err("No student with that email.");
          const count = Math.max(1, Math.min(20, +body.count || 5)), rating = +body.rating || u.puzzle_rating || 800;
          const ids = pickPuzzles(count, rating, body.kind);
          const title = String(body.title || "").trim().slice(0, 80) || count + " puzzles";
          const r = await env.DB.prepare("INSERT INTO assignments (user_id, title, note, items, total, score, progress, due, created_at, teacher_id) VALUES (?, ?, ?, ?, ?, 0, '{}', ?, ?, ?)")
            .bind(u.id, title, String(body.note || "").slice(0, 300), JSON.stringify(ids), ids.length, /^\d{4}-\d{2}-\d{2}$/.test(body.due || "") ? body.due : null, nowISO(), tch ? tch.user_id : null).run();
          return json({ ok: true, id: r.meta.last_row_id, name: u.name, total: ids.length });
        }
        if (route === "POST /api/admin/quiz-puzzles") {
          const ids = pickPuzzles(Math.max(1, Math.min(20, +body.count || 5)), +body.rating || 1000, body.kind);
          return json({ items: ids.map(puzzleItem) });
        }
        if (route === "POST /api/admin/student-notes") { // the coaches' private notes about a student (never shown to the family)
          const id = +body.id || 0, notes = String(body.notes || "").slice(0, 4000);
          if (!(await env.DB.prepare("SELECT 1 FROM users WHERE id = ?").bind(id).first())) return err("No such student.", 404);
          if (tch && !tch.owner && !(await env.DB.prepare("SELECT 1 FROM bookings WHERE user_id = ? AND teacher_id = ?").bind(id, tch.user_id).first())) return err("This student has not booked you.", 403);
          await env.DB.prepare("UPDATE users SET coach_notes = ? WHERE id = ?").bind(notes || null, id).run();
          return json({ ok: true });
        }
        if (route === "GET /api/admin/student") { // one student's whole picture for the coach
          const id = +url.searchParams.get("id") || 0;
          const u = await env.DB.prepare("SELECT id, name, email, age, plan, plan_until, created_at, puzzle_rating, puzzles_solved, puzzles_failed, puzzle_best, pvp_rating, pvp_off, makeup30, makeup60, coach_notes FROM users WHERE id = ?").bind(id).first();
          if (!u) return err("No such student.", 404);
          if (tch && !tch.owner && !(await env.DB.prepare("SELECT 1 FROM bookings WHERE user_id = ? AND teacher_id = ?").bind(id, tch.user_id).first())) return err("This student has not booked you.", 403);
          const lessons = (await env.DB.prepare(`SELECT b.id, b.date, b.time, b.len, b.mode, b.kind, b.status, b.plan, b.board, b.student_name, b.level, b.notes, t.name AS teacher FROM bookings b LEFT JOIN teachers t ON t.user_id = b.teacher_id WHERE b.user_id = ?${scope} ORDER BY b.date DESC, b.time DESC LIMIT 40`).bind(id).all()).results;
          const homework = (await env.DB.prepare("SELECT title, total, score, done_at, created_at, due FROM assignments WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").bind(id).all()).results;
          const quizzes = (await env.DB.prepare("SELECT title, score, total, at FROM quiz_results WHERE user_id = ? ORDER BY at DESC LIMIT 20").bind(id).all()).results;
          const tests = (await env.DB.prepare("SELECT month, level FROM assessments WHERE user_id = ? AND done = 1 AND level IS NOT NULL ORDER BY month DESC LIMIT 6").bind(id).all()).results;
          const games = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN (result = '1-0' AND white_id = ?) OR (result = '0-1' AND black_id = ?) THEN 1 ELSE 0 END) AS w, SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END) AS d FROM games WHERE white_id = ? OR black_id = ?").bind(id, id, id, id).first();
          const botGames = (await env.DB.prepare("SELECT bot, color, result, moves, ended_at FROM bot_games WHERE user_id = ? ORDER BY id DESC LIMIT 8").bind(id).all()).results.map((g) => ({ ...g, length: g.moves.split(" ").length }));
          const memberGames = (await env.DB.prepare("SELECT white_id, white_name, black_name, tc, result, moves, ended_at FROM games WHERE (white_id = ? OR black_id = ?) AND moves != '' ORDER BY ended_at DESC LIMIT 8").bind(id, id).all()).results.map((g) => ({ white: g.white_name, black: g.black_name, tc: g.tc, result: g.result, moves: g.moves, at: g.ended_at, color: g.white_id === id ? "w" : "b" }));
          return json({ student: { ...u, member: !!planActive(u) }, lessons, homework, quizzes, tests, botGames, memberGames, games: { played: games.n || 0, wins: games.w || 0, draws: games.d || 0 } });
        }
        if (route === "GET /api/admin/overview") {
          const from = addDays(nowCT().date, -14);
          const homework = (await env.DB.prepare(`SELECT a.id, a.title, a.total, a.score, a.done_at, a.created_at, a.due, a.progress, u.name, u.email FROM assignments a JOIN users u ON u.id = a.user_id WHERE 1=1${tch ? ` AND (a.teacher_id = ${+tch.user_id}${tch.owner ? " OR a.teacher_id IS NULL" : ""})` : ""} ORDER BY a.id DESC LIMIT 40`).all()).results.map((a) => { let p = {}; try { p = JSON.parse(a.progress || "{}"); } catch (e) {} return { id: a.id, title: a.title, total: a.total, score: a.score, done: !!a.done_at, answered: Object.keys(p).length, name: a.name, email: a.email, created: a.created_at, due: a.due }; });
          const bookings = (await env.DB.prepare(`SELECT b.*, u.name, u.email, u.coach_notes, t.name AS teacher, (SELECT p.plan FROM bookings p WHERE p.user_id = b.user_id AND p.plan IS NOT NULL AND p.id != b.id AND COALESCE(p.student_name, '') = COALESCE(b.student_name, '') AND (p.date < b.date OR (p.date = b.date AND p.time < b.time)) ORDER BY p.date DESC, p.time DESC LIMIT 1) AS last_plan FROM bookings b JOIN users u ON u.id = b.user_id LEFT JOIN teachers t ON t.user_id = b.teacher_id WHERE b.date >= ?${scope} ORDER BY b.date, b.time`).bind(from).all()).results
            .map((b) => ({ ...b, payBy: b.kind === "single" ? payBy(b.date, b.time) : null }));
          // the owner sees every student; other teachers see the students who booked them
          const liveGames = (await env.DB.prepare("SELECT id, white_name, black_name, tc, started_at FROM live_games ORDER BY started_at DESC LIMIT 20").all().catch(() => ({ results: [] }))).results;
          const users = (await env.DB.prepare(`SELECT id, name, email, age, plan, plan_until, makeup30, makeup60, created_at, stripe_sub, pvp_rating, pvp_off, (SELECT COUNT(*) FROM games g WHERE g.white_id = u.id OR g.black_id = u.id) AS games_played, (SELECT COUNT(*) FROM bookings x WHERE x.user_id = u.id AND x.status = 'done') AS lessons_done, (SELECT a.level FROM assessments a WHERE a.user_id = u.id AND a.done = 1 AND a.level IS NOT NULL ORDER BY a.month DESC LIMIT 1) AS test_level, (SELECT x.level FROM bookings x WHERE x.user_id = u.id AND x.level IS NOT NULL ORDER BY x.date DESC LIMIT 1) AS book_level FROM users u WHERE 1=1${boss ? "" : ` AND id IN (SELECT user_id FROM bookings b WHERE 1=1${scope})`} ORDER BY id DESC LIMIT 500`).all()).results;
          const rooms = new Set(bookings.map((b) => "b" + b.id));
          const quizzes = (await env.DB.prepare("SELECT q.title, q.score, q.total, q.at, q.room, u.name FROM quiz_results q JOIN users u ON u.id = q.user_id ORDER BY q.id DESC LIMIT 200").all()).results.filter((q) => boss || rooms.has(q.room)).slice(0, 40);
          const blocked = tch ? (await env.DB.prepare("SELECT date, reason FROM teacher_days_off WHERE teacher_id = ? AND date >= ? ORDER BY date").bind(tch.user_id, nowCT().date).all()).results
            : (await env.DB.prepare("SELECT * FROM blocked_days WHERE date >= ? ORDER BY date").bind(nowCT().date).all()).results;
          const masters = (await env.DB.prepare(`SELECT m.*, (SELECT COUNT(*) FROM master_rsvps r WHERE r.class_id = m.id) AS going, (SELECT GROUP_CONCAT(u.name, ', ') FROM master_rsvps r JOIN users u ON u.id = r.user_id WHERE r.class_id = m.id) AS who FROM master_classes m WHERE m.date >= ? ORDER BY m.date, m.time`).bind(from).all()).results;
          const coaches = (await env.DB.prepare("SELECT user_id AS id, name FROM teachers WHERE active = 1 ORDER BY owner DESC, user_id").all()).results;
          for (const m of masters) { const ok = String(m.agreed || "").split(",").filter(Boolean).map(Number); m.agreedBy = coaches.filter((c) => ok.includes(c.id)).map((c) => c.name); m.waitingFor = coaches.filter((c) => !ok.includes(c.id)).map((c) => c.name); m.iAgreed = !!(tch && ok.includes(tch.user_id)); }
          return json({ bookings, users, liveGames, blocked, masters, homework, quizzes, boss, me: tch ? tch.user_id : null, hours: (tch && tch.hours) || env.HOURS || "10:00-18:00", stripe: !!env.STRIPE_SECRET_KEY, email: !!(env.RESEND_API_KEY && env.COACH_EMAIL) });
        }
        if (route === "POST /api/admin/booking") {
          const b = await myBooking(body.id);
          if (!b) return err("Booking not found, or it belongs to another coach.");
          if (body.action === "decline" || body.action === "cancel") return json({ ok: true, ...(await cancelBooking(env, b, String(body.reason || (body.action === "decline" ? "The coach is not available at that time" : "Canceled by the coach")).slice(0, 300), true)) });
          if (body.action === "accept") {
            if (b.status !== "requested") return err("Only new requests can be accepted.");
            await env.DB.prepare("UPDATE bookings SET status = 'confirmed' WHERE id = ?").bind(b.id).run();
            const u = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(b.user_id).first(), pb = payBy(b.date, b.time);
            if (u) await mail(env, u.email, "Your lesson is accepted", `<p>Hi ${escHTML(b.parent_name || u.name)},</p><p>The ${lessonText(b)}${b.student_name ? ` for <b>${escHTML(b.student_name)}</b>` : ""} is accepted.</p>${b.kind === "single" ? `<p><b>Please pay $${b.price_cents / 100} by ${niceDay(pb.date)} at ${niceTime(pb.time)} Central Time</b> (24 hours before the lesson), or the lesson will be canceled. Pay on your account page: <a href="${url.origin}/account">${url.origin}/account</a></p>` : ""}${b.mode === "offline" ? `<p>The place is shared in the <a href="${WHATSAPP}" style="color:#8a5f1d;font-weight:bold">WhatsApp group</a>.</p>` : "<p>The class happens right on this website. A few minutes before the start, open your account page and press <b>Join class now</b>. A computer or tablet with a camera works best. You will also get a reminder email a few hours before.</p>"}`);
            return json({ ok: true });
          }
          if (body.action === "plan") { const r = await savePlan(env, b, body.plan); return r.error ? err(r.error) : json(r); }
          const status = { done: "done", paid: "paid" }[body.action];
          if (!status) return err("Unknown action.");
          await env.DB.prepare("UPDATE bookings SET status = ? WHERE id = ?").bind(status, b.id).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/masterclass") {
          const title = String(body.title || "Master class").trim().slice(0, 120), date = String(body.date || ""), time = String(body.time || ""), len = [30, 60, 90, 120].includes(+body.len) ? +body.len : 60;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return err("Pick a date and time.");
          if (minutesUntil(date, time) < 60) return err("Pick a time in the future.");
          const details = String(body.details || "").slice(0, 600);
          // a coach suggests the date; it is planned (and members are told) once every coach agrees
          const r = await env.DB.prepare("INSERT INTO master_classes (title, date, time, len, details, created_at, status, agreed, proposed_by) VALUES (?, ?, ?, ?, ?, ?, 'proposed', ?, ?)").bind(title, date, time, len, details, nowISO(), tch ? String(tch.user_id) : "", tch ? tch.user_id : null).run();
          const id = r.meta.last_row_id;
          if (byKey) await env.DB.prepare("UPDATE master_classes SET agreed = (SELECT GROUP_CONCAT(user_id) FROM teachers WHERE active = 1) WHERE id = ?").bind(id).run();
          const done = await settleMaster(env, url, id);
          if (!done.planned && tch) {
            const others = (await env.DB.prepare("SELECT u.email, t.name FROM teachers t JOIN users u ON u.id = t.user_id WHERE t.active = 1 AND t.user_id != ?").bind(tch.user_id).all()).results;
            for (const o of others) await mail(env, o.email, `Master class date to agree on: ${title}`, `<p>Hi ${escHTML(o.name.split(" ")[0])},</p><p>${escHTML(tch.name)} suggested a master class, <b>${escHTML(title)}</b>, on ${niceDay(date)} at ${niceTime(time)} Central Time (${len} minutes). You both teach it, so it needs your OK.</p><p>Agree or say no on your coach page: <a href="${url.origin}/admin">${url.origin}/admin</a></p>`);
          }
          return json({ ok: true, id, ...done });
        }
        if (route === "POST /api/admin/masterclass/agree") {
          if (!tch) return err("Sign in with your teacher account to agree.");
          const m = await env.DB.prepare("SELECT * FROM master_classes WHERE id = ? AND status = 'proposed'").bind(+body.id).first();
          if (!m) return err("That master class is not waiting for an answer.");
          const ok = new Set(String(m.agreed || "").split(",").filter(Boolean)); ok.add(String(tch.user_id));
          await env.DB.prepare("UPDATE master_classes SET agreed = ? WHERE id = ?").bind([...ok].join(","), m.id).run();
          return json({ ok: true, ...(await settleMaster(env, url, m.id)) });
        }
        if (route === "POST /api/admin/masterclass/cancel") {
          // saying no to a suggested date, or canceling a planned one (either coach can)
          const m = await env.DB.prepare("SELECT * FROM master_classes WHERE id = ?").bind(+body.id).first();
          if (!m) return err("Master class not found.");
          await env.DB.prepare("UPDATE master_classes SET status = 'canceled' WHERE id = ?").bind(m.id).run();
          if (m.status === "proposed" && m.proposed_by && tch && m.proposed_by !== tch.user_id) {
            const p = await env.DB.prepare("SELECT email, name FROM users WHERE id = ?").bind(m.proposed_by).first();
            if (p) await mail(env, p.email, `Master class date not agreed: ${m.title}`, `<p>${escHTML(tch.name)} cannot do ${niceDay(m.date)} at ${niceTime(m.time)} for <b>${escHTML(m.title)}</b>. Please suggest another date on your coach page: <a href="${url.origin}/admin">${url.origin}/admin</a></p>`);
          }
          return json({ ok: true });
        }
        if (route === "POST /api/admin/plan") { const no = bossOnly(); if (no) return no;
          const email = cleanEmail(body.email), plan = body.plan;
          if (!["none", "starter", "master"].includes(plan)) return err("Unknown plan.");
          const until = plan === "none" ? null : addDays(nowCT().date, 31 * Math.max(1, Math.min(12, +body.months || 1)));
          const r = await env.DB.prepare("UPDATE users SET plan = ?, plan_until = ? WHERE email = ?").bind(plan, until, email).run();
          if (!r.meta.changes) return err("No account with that email.");
          return json({ ok: true, until });
        }
        if (route === "POST /api/admin/credit") { const no = bossOnly(); if (no) return no;
          const email = cleanEmail(body.email), col = +body.len === 60 ? "makeup60" : "makeup30", n = Math.max(-10, Math.min(10, +body.n || 1));
          const r = await env.DB.prepare(`UPDATE users SET ${col} = MAX(0, ${col} + ?) WHERE email = ?`).bind(n, email).run();
          if (!r.meta.changes) return err("No account with that email.");
          return json({ ok: true });
        }
        if (route === "POST /api/admin/course") { const no = bossOnly(); if (no) return no;
          const u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(cleanEmail(body.email)).first();
          if (!u || !COURSES.some((c) => c.id === body.course)) return err("Check the email and course.");
          await env.DB.prepare("INSERT OR IGNORE INTO courses_owned (user_id, course, created_at) VALUES (?, ?, ?)").bind(u.id, body.course, nowISO()).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/games-off") { // any coach can turn member games off (or back on) for a student
          const t = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(+body.id || 0).first();
          if (!t) return err("No such student.", 404);
          await env.DB.prepare("UPDATE users SET pvp_off = ? WHERE id = ?").bind(body.off ? 1 : 0, t.id).run();
          return json({ ok: true, off: !!body.off });
        }
        if (route === "POST /api/admin/block") {
          const date = String(body.date || "");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err("Pick a date.");
          if (!body.on) { await (tch ? env.DB.prepare("DELETE FROM teacher_days_off WHERE teacher_id = ? AND date = ?").bind(tch.user_id, date) : env.DB.prepare("DELETE FROM blocked_days WHERE date = ?").bind(date)).run(); return json({ ok: true }); }
          const reason = String(body.reason || "No lessons this day").slice(0, 200);
          await (tch ? env.DB.prepare("INSERT OR REPLACE INTO teacher_days_off (teacher_id, date, reason) VALUES (?, ?, ?)").bind(tch.user_id, date, reason) : env.DB.prepare("INSERT OR REPLACE INTO blocked_days (date, reason) VALUES (?, ?)").bind(date, reason)).run();
          const hit = (await env.DB.prepare(`SELECT b.* FROM bookings b WHERE b.date = ? AND b.status IN ('requested','confirmed','paid')${scope}`).bind(date).all()).results;
          for (const b of hit) await cancelBooking(env, b, "Canceled by the coach: " + reason, true);
          return json({ ok: true, canceled: hit.length });
        }
        if (route === "GET /api/admin/passes") { const no = bossOnly(); if (no) return no;
          const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM site_passes").first();
          return json({ passes: n.n, maintenance: env.MAINTENANCE === "1" });
        }
        if (route === "POST /api/admin/passes/revoke") { const no = bossOnly(); if (no) return no;
          const r2 = await env.DB.prepare("DELETE FROM site_passes").run();
          return json({ ok: true, removed: r2.meta.changes || 0 });
        }
        if (route === "POST /api/admin/sweep") return bossOnly() || json({ ok: true, changed: await sweep(env) });
        if (route === "GET /api/admin/checklist") { // owner only: which launch steps are done (yes or no only, never the values)
          return bossOnly() || json({ items: [
            { name: "Admin key (ADMIN_KEY)", done: !!env.ADMIN_KEY, how: "npx wrangler secret put ADMIN_KEY" },
            { name: "Emails (RESEND_API_KEY)", done: !!env.RESEND_API_KEY, how: "npx wrangler secret put RESEND_API_KEY" },
            { name: "Sender address on your own domain (MAIL_FROM)", done: !!env.MAIL_FROM, how: "npx wrangler secret put MAIL_FROM" },
            { name: "Coach email for new bookings (COACH_EMAIL)", done: !!env.COACH_EMAIL, how: "npx wrangler secret put COACH_EMAIL" },
            { name: "Card payments (STRIPE_SECRET_KEY)", done: !!env.STRIPE_SECRET_KEY, how: "npx wrangler secret put STRIPE_SECRET_KEY" },
            { name: "Payment confirmations (STRIPE_WEBHOOK_SECRET)", done: !!env.STRIPE_WEBHOOK_SECRET, how: "npx wrangler secret put STRIPE_WEBHOOK_SECRET" },
            { name: "Google sign-in", done: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), how: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET" },
          ], maintenance: env.MAINTENANCE === "1" });
        }
      }
      return err("Not found", 404);
    } catch (e) {
      if (!e.status) console.error(req.method, url.pathname, e && e.stack); // shows in the Cloudflare logs
      return err(e.status ? e.message : "Something went wrong. Please try again.", e.status || 500);
    }
}
