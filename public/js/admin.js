// Coach tools: needs the coach key (the ADMIN_KEY secret in Cloudflare).
(function () {
  let KEY = sessionStorage.getItem("rf-admin") || "";
  const call = async (path, data) => {
    const r = await fetch(path, { method: data ? "POST" : "GET", headers: { "x-admin-key": KEY, "content-type": "application/json" }, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Something went wrong.");
    return j;
  };
  const say = (t) => (byId("adminMsg").textContent = t);
  const fmtT = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  async function load() {
    let d;
    try { d = await call("/api/admin/overview"); } catch (e) { byId("keyErr").textContent = e.message; byId("adminBody").hidden = true; byId("keyPanel").hidden = false; return; }
    sessionStorage.setItem("rf-admin", KEY);
    byId("keyPanel").hidden = true; byId("adminBody").hidden = false;
    const live = d.bookings.filter((b) => b.status !== "canceled");
    byId("bkTable").innerHTML = `<tr><th>When (CT)</th><th>Student</th><th>Lesson</th><th>Status</th><th></th></tr>` + (live.length ? live.map((b) => `<tr>
      <td>${esc(b.date)}<br><small>${fmtT(b.time)}</small></td><td>${esc(b.name)}<br><small>${esc(b.email)}</small></td>
      <td>${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}<br><small>${b.kind}${b.price_cents ? ", " + money(b.price_cents) : ""}${b.notes ? ": " + esc(b.notes) : ""}</small></td>
      <td>${esc({ requested: "new request", confirmed: b.kind === "single" ? "accepted, not paid" : "accepted" }[b.status] || b.status)}${b.payBy && ["requested", "confirmed"].includes(b.status) ? `<br><small>pay by ${esc(b.payBy.date)} ${fmtT(b.payBy.time)}</small>` : ""}</td><td><div class="inline-form">
        ${b.status === "requested" ? `<button class="btn btn-gold btn-sm" data-act="accept" data-id="${b.id}">Accept</button><button class="btn btn-ghost btn-sm" data-act="decline" data-id="${b.id}">Decline</button>` : ""}
        ${b.status === "confirmed" && b.kind === "single" ? `<button class="btn btn-ghost btn-sm" data-act="paid" data-id="${b.id}">Mark paid</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-ghost btn-sm" data-act="done" data-id="${b.id}">Done</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${b.id}">Cancel</button>` : ""}</div></td></tr>`).join("") : `<tr><td colspan="5"><small>No upcoming lessons.</small></td></tr>`);
    byId("bkTable").querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
      let reason;
      if (b.dataset.act === "cancel") { reason = prompt("Reason for canceling (the student sees this):", "Canceled by the coach"); if (reason === null) return; }
      if (b.dataset.act === "decline") { reason = prompt("Reason for declining (the student sees this):", "The coach is not available at that time"); if (reason === null) return; }
      try { const r = await call("/api/admin/booking", { id: +b.dataset.id, action: b.dataset.act, reason }); say(r.refunded ? "Canceled and refunded." : r.credit ? "Done. The student got a make-up class." : b.dataset.act === "accept" ? "Accepted. The student is told (when email is on)." : "Saved."); load(); } catch (e) { say(e.message); }
    }));
    const req = live.filter((b) => b.status === "requested").length;
    byId("reqCount").textContent = req ? req + " new" : "";
    byId("mcTable").innerHTML = `<tr><th>Master class</th><th>When (CT)</th><th>Coming</th><th>Status</th><th></th></tr>` + (d.masters.length ? d.masters.map((m) => `<tr><td>${esc(m.title)}<br><small>${esc(m.details || "")}</small></td><td>${esc(m.date)}<br><small>${fmtT(m.time)}, ${m.len} min</small></td><td>${m.going}<br><small>${esc(m.who || "")}</small></td><td>${esc(m.status)}</td><td>${m.status === "planned" ? `<button class="btn btn-ghost btn-sm" data-mc="${m.id}">Cancel</button>` : ""}</td></tr>`).join("") : `<tr><td colspan="5"><small>No master classes yet.</small></td></tr>`);
    byId("mcTable").querySelectorAll("[data-mc]").forEach((b) => (b.onclick = async () => { if (!confirm("Cancel this master class?")) return; await call("/api/admin/masterclass/cancel", { id: +b.dataset.mc }); load(); }));
    byId("blockedList").innerHTML = d.blocked.length ? d.blocked.map((x) => `<div class="inline-form" style="margin-bottom:6px"><span>${esc(x.date)}: ${esc(x.reason || "")}</span><button class="link-btn" data-unblock="${x.date}">Open this day again</button></div>`).join("") : "";
    byId("blockedList").querySelectorAll("[data-unblock]").forEach((b) => (b.onclick = async () => { await call("/api/admin/block", { date: b.dataset.unblock, on: false }); load(); }));
    byId("userTable").innerHTML = `<tr><th>Student</th><th>Membership</th><th>Make-up</th><th>Joined</th></tr>` + d.users.map((u) => `<tr><td>${esc(u.name)}<br><small>${esc(u.email)}</small></td>
      <td>${u.plan !== "none" && u.plan_until ? `${esc(u.plan)}<br><small>through ${esc(u.plan_until)}${u.stripe_sub ? ", card" : ""}</small>` : "<small>none</small>"}</td>
      <td><small>${u.makeup30} x 30 min, ${u.makeup60} x 1 hour</small></td><td><small>${esc((u.created_at || "").slice(0, 10))}</small></td></tr>`).join("");
    say([d.stripe ? "" : "Online payment is off until the Stripe keys are added: mark single lessons paid by hand, and set memberships below.", d.email ? "" : "Emails are off until RESEND_API_KEY and COACH_EMAIL are added, so check this page for new requests."].filter(Boolean).join(" "));
  }
  const form = (id, path, map) => byId(id).addEventListener("submit", async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    try { const r = await call(path, map ? map(f) : f); say(r.canceled !== undefined ? `Day canceled. ${r.canceled} lesson(s) canceled.` : r.members !== undefined ? `Announced to ${r.members} Master member(s)${r.sent ? `, ${r.sent} emailed` : ""}.` : "Saved."); e.target.reset(); load(); } catch (x) { say(x.message); }
  });
  form("blockForm", "/api/admin/block", (f) => ({ ...f, on: true }));
  form("mcForm", "/api/admin/masterclass");
  form("planForm", "/api/admin/plan");
  form("creditForm", "/api/admin/credit");
  form("courseForm", "/api/admin/course");
  byId("keyForm").addEventListener("submit", (e) => { e.preventDefault(); KEY = byId("keyIn").value.trim(); byId("keyErr").textContent = ""; load(); });
  if (KEY) load();
})();
