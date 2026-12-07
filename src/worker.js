// Royal Fork Coaching: accounts, bookings, memberships, puzzles, courses, payments and coach tools.
import { COURSES } from "./courses.js";
import PUZZLES from "./puzzles.json";

/* ---------------- prices (server side, the only source of truth) ---------------- */
const LESSON_PRICES = { online: { 30: 1500, 60: 2500 }, offline: { 30: 2500, 60: 4500 } };
const PLANS = {
  starter: { name: "Starter", price: 4000, allow: { 30: 1, 60: 0, offline30: 0 }, puzzlesPerDay: 25, courseDiscount: 0.5 },
  master: { name: "Master", price: 7000, allow: { 30: 2, 60: 1, offline30: 1 }, puzzlesPerDay: Infinity, courseDiscount: 1 },
};
const coursePrice = (env) => +(env.COURSE_PRICE_CENTS || 2000);
const TZ = "America/Chicago";
const SESSION_DAYS = 30;
const BUSY = ["requested", "confirmed", "paid", "done"];

/* ---------------- small helpers ---------------- */
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const err = (msg, status = 400, extra = {}) => json({ error: msg, ...extra }, status);
const nowISO = () => new Date().toISOString();
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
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

// Central Time "now"
function nowCT() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dow = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const weekKey = (d) => (dow(d) === 0 ? addDays(d, -1) : d); // the Saturday of that weekend
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toHM = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
function hours(env) {
  const [a, b] = String(env.HOURS || "10:00-18:00").split("-");
  return [toMin(a), toMin(b)];
}
const planActive = (u) => u && u.plan !== "none" && PLANS[u.plan] && u.plan_until && u.plan_until >= nowCT().date;

/* ---------------- sessions ---------------- */
function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|; )" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
async function currentUser(req, env) {
  const t = cookie(req, "rf_session");
  if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const row = await env.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?").bind(t, Date.now()).first();
  return row || null;
}
async function startSession(env, userId) {
  const token = randHex(32);
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)").bind(token, userId, Date.now() + SESSION_DAYS * 864e5).run();
  return `rf_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
const publicUser = (u) => u && ({
  name: u.name, email: u.email, plan: planActive(u) ? u.plan : "none", planName: planActive(u) ? PLANS[u.plan].name : null,
  planUntil: planActive(u) ? u.plan_until : null, renews: !!u.stripe_sub, makeup30: u.makeup30, makeup60: u.makeup60,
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
async function stripe(env, path, params, method = "POST") {
  const r = await fetch("https://api.stripe.com/v1/" + path, { method, headers: { authorization: "Bearer " + env.STRIPE_SECRET_KEY, "content-type": "application/x-www-form-urlencoded" }, body: method === "GET" ? undefined : formEncode(params || {}) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || "Stripe error");
  return data;
}
async function verifyStripe(req, env, body) {
  const sig = req.headers.get("stripe-signature") || "";
  const parts = Object.fromEntries(sig.split(",").map((x) => x.split("=")).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const t = parts.t, v1s = sig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  if (!t || !v1s.length || Math.abs(Date.now() / 1000 - +t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(env.STRIPE_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${body}`)));
  return v1s.some((v) => safeEqual(v, mac));
}
async function refundBooking(env, b) {
  if (!b.pay_ref || !env.STRIPE_SECRET_KEY) return false;
  try { await stripe(env, "refunds", { payment_intent: b.pay_ref }); return true; } catch (e) { return false; }
}

/* ---------------- bookings ---------------- */
async function busyFor(env, from, to) {
  const rows = await env.DB.prepare("SELECT date, time, len, status, created_at FROM bookings WHERE date >= ? AND date <= ? AND status != 'canceled'").bind(from, to).all();
  const cutoff = Date.now() - 30 * 60 * 1000;
  return rows.results.filter((b) => BUSY.includes(b.status) || (b.status === "unpaid" && Date.parse(b.created_at) > cutoff));
}
async function weekendDays(env, weeks = 5) {
  const { date, minutes } = nowCT();
  const days = [];
  for (let i = 0; days.length < weeks * 2 && i < 60; i++) { const d = addDays(date, i); if ([0, 6].includes(dow(d))) days.push(d); }
  const blocked = (await env.DB.prepare("SELECT date, reason FROM blocked_days WHERE date >= ?").bind(date).all()).results;
  return { days, blocked: Object.fromEntries(blocked.map((b) => [b.date, b.reason || ""])), today: date, nowMin: minutes };
}
function freeStarts(day, len, busy, env, today, nowMin) {
  const [open, close] = hours(env), out = [];
  const taken = busy.filter((b) => b.date === day).map((b) => [toMin(b.time), toMin(b.time) + b.len]);
  for (let t = open; t + len <= close; t += 30) {
    if (day === today && t < nowMin + 12 * 60) continue;
    if (day === addDays(today, 1) && t + 24 * 60 < nowMin + 12 * 60) continue;
    if (taken.some(([a, b]) => t < b && t + len > a)) continue;
    out.push(toHM(t));
  }
  return out;
}
async function memberUse(env, u, wk) {
  const rows = (await env.DB.prepare("SELECT date, len, mode FROM bookings WHERE user_id = ? AND kind = 'member' AND status != 'canceled' AND date >= ? AND date <= ?").bind(u.id, wk, addDays(wk, 1)).all()).results;
  return { 30: rows.filter((r) => r.len === 30).length, 60: rows.filter((r) => r.len === 60).length, offline30: rows.filter((r) => r.len === 30 && r.mode === "offline").length };
}
async function cancelBooking(env, b, reason, byCoach) {
  await env.DB.prepare("UPDATE bookings SET status = 'canceled', reason = ? WHERE id = ?").bind(reason || null, b.id).run();
  let refunded = false, credit = false;
  if (b.kind === "makeup" || (byCoach && b.kind === "member")) {
    await env.DB.prepare(`UPDATE users SET ${b.len === 60 ? "makeup60 = makeup60 + 1" : "makeup30 = makeup30 + 1"} WHERE id = ?`).bind(b.user_id).run();
    credit = true;
  }
  if (b.kind === "single" && b.status === "paid") refunded = await refundBooking(env, b);
  return { refunded, credit };
}

/* ---------------- router ---------------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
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

      /* ----- accounts ----- */
      if (route === "GET /api/me") {
        if (!user) return json({ user: null, stripe: !!env.STRIPE_SECRET_KEY });
        const day = nowCT().date, log = await env.DB.prepare("SELECT count FROM puzzle_log WHERE user_id = ? AND day = ?").bind(user.id, day).first();
        const owned = (await env.DB.prepare("SELECT course FROM courses_owned WHERE user_id = ?").bind(user.id).all()).results.map((r) => r.course);
        const pu = publicUser(user), lim = pu.plan !== "none" ? PLANS[pu.plan].puzzlesPerDay : 0;
        return json({ user: pu, stripe: !!env.STRIPE_SECRET_KEY, puzzlesToday: log ? log.count : 0, puzzleLimit: lim === Infinity ? null : lim, courses: owned });
      }
      if (route === "POST /api/signup") {
        const name = String(body.name || "").trim().slice(0, 80), email = cleanEmail(body.email), pass = String(body.password || "");
        if (!name) return err("Please enter your name.");
        if (!validEmail(email)) return err("Please enter a valid email.");
        if (pass.length < 8) return err("Your password needs at least 8 characters.");
        if (!body.agree) return err("Please agree to the Terms of Service.");
        if (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first()) return err("An account with that email already exists. Try logging in.");
        const salt = randHex(16), hash = await hashPass(pass, salt);
        const r = await env.DB.prepare("INSERT INTO users (email, name, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)").bind(email, name, hash, salt, nowISO()).run();
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, r.meta.last_row_id) });
      }
      if (route === "POST /api/login") {
        const email = cleanEmail(body.email), pass = String(body.password || "");
        const since = Date.now() - 15 * 60 * 1000;
        const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_fails WHERE email = ? AND ts > ?").bind(email, since).first();
        if (fails.n >= 8) return err("Too many tries. Please wait 15 minutes and try again.", 429);
        const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        const ok = u && safeEqual(await hashPass(pass, u.salt), u.pass_hash);
        if (!ok) { await env.DB.prepare("INSERT INTO login_fails (email, ts) VALUES (?, ?)").bind(email, Date.now()).run(); return err("That email and password do not match.", 401); }
        await env.DB.prepare("DELETE FROM login_fails WHERE email = ?").bind(email).run();
        return json({ ok: true }, 200, { "set-cookie": await startSession(env, u.id) });
      }
      if (route === "POST /api/logout") {
        const t = cookie(req, "rf_session"); if (t) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(t).run();
        return json({ ok: true }, 200, { "set-cookie": "rf_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
      }

      /* ----- booking ----- */
      if (route === "GET /api/slots") {
        const len = url.searchParams.get("len") === "60" ? 60 : 30;
        const { days, blocked, today, nowMin } = await weekendDays(env);
        const busy = await busyFor(env, days[0], days[days.length - 1]);
        return json({
          timezone: "Central Time", prices: LESSON_PRICES,
          days: days.map((d) => ({ date: d, closed: d in blocked, reason: blocked[d] || "", times: d in blocked ? [] : freeStarts(d, len, busy, env, today, nowMin) })),
        });
      }
      if (route === "POST /api/book") {
        const u = need();
        const len = +body.len === 60 ? 60 : 30, mode = body.mode === "offline" ? "offline" : "online", date = String(body.date || ""), time = String(body.time || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return err("Please pick a day and time.");
        const { days, blocked, today, nowMin } = await weekendDays(env);
        if (!days.includes(date) || date in blocked) return err("That day is not open for lessons.");
        const busy = await busyFor(env, date, date);
        if (!freeStarts(date, len, busy, env, today, nowMin).includes(time)) return err("Sorry, that time was just taken. Please pick another.");
        // which kind of class is this?
        let kind = "single", price = LESSON_PRICES[mode][len];
        if (planActive(u)) {
          const P = PLANS[u.plan], used = await memberUse(env, u, weekKey(date));
          const fits = used[len] < P.allow[len] && (mode === "online" || (len === 30 && used.offline30 < P.allow.offline30));
          if (fits) { kind = "member"; price = 0; }
        }
        if (kind === "single" && mode === "online" && u[`makeup${len}`] > 0) {
          kind = "makeup"; price = 0;
          await env.DB.prepare(`UPDATE users SET makeup${len} = makeup${len} - 1 WHERE id = ? AND makeup${len} > 0`).bind(u.id).run();
        }
        const status = kind !== "single" ? "confirmed" : env.STRIPE_SECRET_KEY ? "unpaid" : "requested";
        const notes = String(body.notes || "").slice(0, 600);
        const r = await env.DB.prepare("INSERT INTO bookings (user_id, date, time, len, mode, kind, price_cents, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(u.id, date, time, len, mode, kind, price, status, notes, nowISO()).run();
        return json({ ok: true, id: r.meta.last_row_id, kind, price, status, pay: status === "unpaid" });
      }
      if (route === "GET /api/bookings") {
        const u = need();
        const rows = (await env.DB.prepare("SELECT id, date, time, len, mode, kind, price_cents, status, reason FROM bookings WHERE user_id = ? AND date >= ? ORDER BY date, time").bind(u.id, addDays(nowCT().date, -60)).all()).results;
        const cutoff = Date.now() - 30 * 60 * 1000;
        return json({ bookings: rows.filter((b) => b.status !== "unpaid") });
      }
      if (route === "POST /api/bookings/cancel") {
        const u = need();
        const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ?").bind(+body.id, u.id).first();
        if (!b || b.status === "canceled") return err("Booking not found.");
        const { date, minutes } = nowCT();
        const hoursLeft = ((Date.parse(b.date) - Date.parse(date)) / 864e5) * 24 + (toMin(b.time) - minutes) / 60;
        if (hoursLeft < 24) return err("Lessons can be canceled online up to 24 hours before. Please message the coach.");
        const r = await cancelBooking(env, b, "Canceled by student", false);
        return json({ ok: true, ...r });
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
          params = { ...common, mode: "subscription", success_url: base + "/account.html?paid=plan", cancel_url: base + "/account.html",
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: P.price, recurring: { interval: "month" }, product_data: { name: `Royal Fork Coaching ${P.name} membership` } } } },
            metadata: { kind: "plan", item: body.item, user: u.id }, subscription_data: { metadata: { kind: "plan", item: body.item, user: u.id } } };
        } else if (body.kind === "course") {
          const c = COURSES.find((x) => x.id === body.item); if (!c) return err("Unknown course.");
          if (planActive(u) && u.plan === "master") return err("Master includes every course already.");
          let amount = coursePrice(env); if (planActive(u)) amount = Math.round(amount * (1 - PLANS[u.plan].courseDiscount));
          params = { ...common, mode: "payment", success_url: base + "/courses.html?paid=" + c.id, cancel_url: base + "/courses.html",
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: amount, product_data: { name: c.title + " (course)" } } } },
            metadata: { kind: "course", item: c.id, user: u.id } };
        } else if (body.kind === "lesson") {
          const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ? AND status = 'unpaid'").bind(+body.item, u.id).first();
          if (!b) return err("That booking is no longer waiting for payment. Please book again.");
          params = { ...common, mode: "payment", success_url: base + "/account.html?paid=lesson", cancel_url: base + "/book.html?canceled=1",
            expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
            line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: b.price_cents, product_data: { name: `${b.len} minute ${b.mode} chess lesson, ${b.date} ${b.time} CT` } } } },
            metadata: { kind: "lesson", item: b.id, user: u.id } };
        } else return err("Unknown item.");
        const s = await stripe(env, "checkout/sessions", params);
        return json({ url: s.url });
      }
      if (route === "POST /api/portal") {
        const u = need();
        if (!env.STRIPE_SECRET_KEY || !u.stripe_customer) return err("No billing account yet.");
        const s = await stripe(env, "billing_portal/sessions", { customer: u.stripe_customer, return_url: url.origin + "/account.html" });
        return json({ url: s.url });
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
          if (m.kind === "lesson") await env.DB.prepare("UPDATE bookings SET status = 'paid', pay_ref = ? WHERE id = ? AND user_id = ?").bind(o.payment_intent || null, +m.item, uid).run();
        }
        if (ev.type === "invoice.paid" && o.subscription) {
          const end = o.lines?.data?.[0]?.period?.end;
          if (end) await env.DB.prepare("UPDATE users SET plan_until = ? WHERE stripe_sub = ?").bind(addDays(new Date(end * 1000).toISOString().slice(0, 10), 1), o.subscription).run();
        }
        if (ev.type === "customer.subscription.deleted") await env.DB.prepare("UPDATE users SET stripe_sub = NULL WHERE stripe_sub = ?").bind(o.id).run();
        return json({ ok: true });
      }

      /* ----- puzzles (members only) ----- */
      if (route === "GET /api/puzzle") {
        const u = need();
        if (!planActive(u)) return err("Puzzles are for members. Join Starter or Master to unlock them.", 403, { members: true });
        const P = PLANS[u.plan], day = nowCT().date;
        const log = await env.DB.prepare("SELECT count FROM puzzle_log WHERE user_id = ? AND day = ?").bind(u.id, day).first(), used = log ? log.count : 0;
        if (used >= P.puzzlesPerDay) return err(`You have used all ${P.puzzlesPerDay} puzzles for today. Come back tomorrow, or upgrade to Master for unlimited puzzles.`, 429, { limit: true });
        await env.DB.prepare("INSERT INTO puzzle_log (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1").bind(u.id, day).run();
        const want = { easy: [1], medium: [2], hard: [2, 3] }[url.searchParams.get("level")] || [1, 2, 3];
        const pool = PUZZLES.filter((x) => want.includes(x.mate));
        const pz = (pool.length ? pool : PUZZLES)[Math.floor(Math.random() * (pool.length || PUZZLES.length))];
        return json({ puzzle: pz, used: used + 1, limit: P.puzzlesPerDay === Infinity ? null : P.puzzlesPerDay });
      }
      if (route === "GET /api/bots") {
        const u = need();
        if (!planActive(u)) return err("Bots are for members. Join Starter or Master to unlock them.", 403, { members: true });
        return json({ ok: true });
      }

      /* ----- courses ----- */
      if (route === "GET /api/courses") {
        const owned = user ? (await env.DB.prepare("SELECT course FROM courses_owned WHERE user_id = ?").bind(user.id).all()).results.map((r) => r.course) : [];
        const master = planActive(user) && user.plan === "master";
        let price = coursePrice(env); if (planActive(user)) price = Math.round(price * (1 - PLANS[user.plan].courseDiscount));
        return json({ loggedIn: !!user, courses: COURSES.map((c) => ({ id: c.id, title: c.title, desc: c.desc, lessons: c.lessons.map((l) => l.title), owned: master || owned.includes(c.id), included: master, price, fullPrice: coursePrice(env) })) });
      }
      const cm = p.match(/^\/api\/course\/([a-z0-9-]+)$/);
      if (cm && req.method === "GET") {
        const u = need(), c = COURSES.find((x) => x.id === cm[1]);
        if (!c) return err("Course not found.", 404);
        const ok = (planActive(u) && u.plan === "master") || (await env.DB.prepare("SELECT 1 FROM courses_owned WHERE user_id = ? AND course = ?").bind(u.id, c.id).first());
        if (!ok) return err("Buy this course to open it.", 403);
        return json({ course: c });
      }

      /* ----- coach tools ----- */
      if (p.startsWith("/api/admin/")) {
        if (!env.ADMIN_KEY || !safeEqual(req.headers.get("x-admin-key"), env.ADMIN_KEY)) return err("Wrong coach key.", 401);
        if (route === "GET /api/admin/overview") {
          const from = addDays(nowCT().date, -14);
          const bookings = (await env.DB.prepare("SELECT b.*, u.name, u.email FROM bookings b JOIN users u ON u.id = b.user_id WHERE b.date >= ? AND b.status != 'unpaid' ORDER BY b.date, b.time").bind(from).all()).results;
          const users = (await env.DB.prepare("SELECT id, name, email, plan, plan_until, makeup30, makeup60, created_at, stripe_sub FROM users ORDER BY id DESC LIMIT 500").all()).results;
          const blocked = (await env.DB.prepare("SELECT * FROM blocked_days WHERE date >= ? ORDER BY date").bind(nowCT().date).all()).results;
          return json({ bookings, users, blocked, hours: env.HOURS || "10:00-18:00", stripe: !!env.STRIPE_SECRET_KEY });
        }
        if (route === "POST /api/admin/booking") {
          const b = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(+body.id).first();
          if (!b) return err("Booking not found.");
          if (body.action === "cancel") return json({ ok: true, ...(await cancelBooking(env, b, String(body.reason || "Canceled by the coach").slice(0, 300), true)) });
          const status = { confirm: "confirmed", done: "done", paid: "paid" }[body.action];
          if (!status) return err("Unknown action.");
          await env.DB.prepare("UPDATE bookings SET status = ? WHERE id = ?").bind(status, b.id).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/plan") {
          const email = cleanEmail(body.email), plan = body.plan;
          if (!["none", "starter", "master"].includes(plan)) return err("Unknown plan.");
          const until = plan === "none" ? null : addDays(nowCT().date, 31 * Math.max(1, Math.min(12, +body.months || 1)));
          const r = await env.DB.prepare("UPDATE users SET plan = ?, plan_until = ? WHERE email = ?").bind(plan, until, email).run();
          if (!r.meta.changes) return err("No account with that email.");
          return json({ ok: true, until });
        }
        if (route === "POST /api/admin/credit") {
          const email = cleanEmail(body.email), col = +body.len === 60 ? "makeup60" : "makeup30", n = Math.max(-10, Math.min(10, +body.n || 1));
          const r = await env.DB.prepare(`UPDATE users SET ${col} = MAX(0, ${col} + ?) WHERE email = ?`).bind(n, email).run();
          if (!r.meta.changes) return err("No account with that email.");
          return json({ ok: true });
        }
        if (route === "POST /api/admin/course") {
          const email = cleanEmail(body.email), u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
          if (!u || !COURSES.some((c) => c.id === body.course)) return err("Check the email and course.");
          await env.DB.prepare("INSERT OR IGNORE INTO courses_owned (user_id, course, created_at) VALUES (?, ?, ?)").bind(u.id, body.course, nowISO()).run();
          return json({ ok: true });
        }
        if (route === "POST /api/admin/block") {
          const date = String(body.date || "");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err("Pick a date.");
          if (!body.on) { await env.DB.prepare("DELETE FROM blocked_days WHERE date = ?").bind(date).run(); return json({ ok: true }); }
          const reason = String(body.reason || "No lessons this day").slice(0, 200);
          await env.DB.prepare("INSERT OR REPLACE INTO blocked_days (date, reason) VALUES (?, ?)").bind(date, reason).run();
          const hit = (await env.DB.prepare("SELECT * FROM bookings WHERE date = ? AND status NOT IN ('canceled')").bind(date).all()).results;
          for (const b of hit) await cancelBooking(env, b, "Canceled by the coach: " + reason, true);
          return json({ ok: true, canceled: hit.length });
        }
      }
      return err("Not found", 404);
    } catch (e) {
      return err(e.status ? e.message : "Something went wrong. Please try again.", e.status || 500);
    }
  },
};
