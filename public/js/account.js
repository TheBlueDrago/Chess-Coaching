// Account page: membership, lessons, training links, log out.
(async function () {
  const me = await meReady;
  if (!me.user) return (location.href = "login.html?next=" + encodeURIComponent("account.html" + location.search));
  const u = me.user, qs = new URLSearchParams(location.search);
  byId("hello").textContent = "Hi, " + u.name.split(" ")[0];
  byId("helloSub").textContent = u.plan !== "none" ? `${u.planName} member` : "Welcome to Royal Fork Coaching.";
  byId("acctEmail").textContent = u.email;
  const paid = qs.get("paid");
  if (paid === "plan") flash("Thank you! Your membership is being switched on. If it does not show yet, refresh in a few seconds.", "good");
  if (paid === "lesson") flash("Thank you! Your lesson is paid and booked.", "good");

  /* membership */
  const PLANS = [
    { id: "starter", name: "Starter", price: "$40", feat: false, items: ["One 30 min online class a week", "Bots", "25 puzzles a day", "Half price courses"] },
    { id: "master", name: "Master", price: "$70", feat: true, items: ["One 1 hour + two 30 min classes a week", "One 30 min class can be in person", "Bots and unlimited puzzles", "All courses included"] },
  ];
  const pb = byId("planBody");
  if (u.plan !== "none") {
    const credits = [u.makeup30 && `${u.makeup30} make-up 30 min`, u.makeup60 && `${u.makeup60} make-up 1 hour`].filter(Boolean).join(", ");
    pb.innerHTML = `<div class="plan-now"><div><b>${esc(u.planName)}</b><p class="muted" style="margin:4px 0 0">${u.renews ? "Renews monthly. " : ""}Active through ${esc(u.planUntil)}.</p></div>
      ${u.renews ? `<button class="btn btn-ghost btn-sm" id="portalBtn">Manage billing</button>` : ""}</div>
      <p style="margin-top:14px">${u.plan === "master" ? "Each week: one 1 hour class and two 30 minute classes. One 30 minute class can be in person." : "Each week: one 30 minute online class."} Book them on the booking page.${credits ? ` <b>Make-up classes:</b> ${credits}.` : ""}</p>`;
    const pbtn = byId("portalBtn");
    if (pbtn) pbtn.onclick = async () => { try { location.href = (await api("/api/portal", {})).url; } catch (e) { flash(esc(e.message), "bad"); } };
  } else {
    pb.innerHTML = `<p>Join for weekly classes, bots and puzzles. Charged monthly, cancel any time. Some classes may be canceled; missed classes are made up.</p>
      <div class="mini-plans">${PLANS.map((p) => `<div class="mini-plan${p.feat ? " feat" : ""}"><h3>${p.name}</h3><div class="pr">${p.price} <small>per month</small></div><ul>${p.items.map((i) => `<li>${i}</li>`).join("")}</ul><button class="btn ${p.feat ? "btn-gold" : "btn-ghost"} btn-sm" data-join="${p.id}">Join ${p.name}</button></div>`).join("")}</div>
      ${me.stripe ? "" : `<p class="note" style="margin-top:14px">Online payment is being set up. To join now, message the coach and your membership will be switched on for you.</p>`}`;
    pb.querySelectorAll("[data-join]").forEach((b) => (b.onclick = () => join(b.dataset.join, b)));
    const want = qs.get("join");
    if (want && me.stripe) { const b = pb.querySelector(`[data-join="${want}"]`); if (b) b.focus(); }
  }
  async function join(plan, btn) {
    btn.disabled = true;
    try { location.href = (await api("/api/checkout", { kind: "plan", item: plan })).url; }
    catch (e) { flash(esc(e.message), "bad"); btn.disabled = false; }
  }

  /* training links */
  const member = u.plan !== "none";
  byId("quick").innerHTML = [
    ["puzzles.html", "Puzzles", member ? (me.puzzleLimit ? `${Math.max(0, me.puzzleLimit - me.puzzlesToday)} left today` : "Unlimited") : "Members"],
    ["play.html", "Play the bots", member ? "5 bots" : "Members"],
    ["courses.html", "Courses", u.plan === "master" ? "All included" : me.courses.length ? `${me.courses.length} owned` : u.plan === "starter" ? "Half price" : "Buy a course"],
    ["assessment.html", "Skill assessment", "Free"],
  ].map(([h, t, s]) => `<a href="${h}" class="${s === "Members" ? "lock" : ""}">${t}<small>${s}</small></a>`).join("");

  /* lessons */
  async function loadBookings() {
    const { bookings } = await api("/api/bookings");
    const L = byId("bkList");
    if (!bookings.length) return (L.innerHTML = `<p class="muted">No lessons yet.</p>`);
    const fmt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
    const label = { requested: "Waiting for the coach", confirmed: "Booked", paid: "Paid", canceled: "Canceled", done: "Done" };
    L.innerHTML = bookings.map((b) => {
      const t = new Date(`${b.date}T${b.time}:00`), [h, m] = b.time.split(":").map(Number);
      const time = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
      const what = `${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}${b.kind === "member" ? ", membership class" : b.kind === "makeup" ? ", make-up class" : ""}`;
      const canCancel = !["canceled", "done"].includes(b.status);
      return `<div class="bk"><b>${fmt(b.date)}, ${time} CT</b><span class="tag ${b.status}">${label[b.status] || b.status}</span>
        <small>${what}${b.price_cents ? ", " + money(b.price_cents) : ""}${b.reason ? ". " + esc(b.reason) : ""}</small>${canCancel ? `<button class="link-btn" data-cancel="${b.id}">Cancel</button>` : ""}</div>`;
    }).join("");
    L.querySelectorAll("[data-cancel]").forEach((btn) => (btn.onclick = async () => {
      if (!confirm("Cancel this lesson?")) return;
      try { const r = await api("/api/bookings/cancel", { id: +btn.dataset.cancel }); flash(r.refunded ? "Canceled. Your refund is on its way." : r.credit ? "Canceled. You have a make-up class to book." : "Canceled.", "good"); loadBookings(); }
      catch (e) { flash(esc(e.message), "bad"); }
    }));
  }
  loadBookings().catch((e) => (byId("bkList").innerHTML = `<p class="muted">${esc(e.message)}</p>`));

  byId("logoutBtn").onclick = async () => { await api("/api/logout", {}).catch(() => {}); location.href = "index.html"; };
})();
