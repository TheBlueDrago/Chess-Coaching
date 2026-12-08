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
  let D = null, calMonth = null;
  byId("csvBtn").onclick = () => {
    if (!D) return;
    const q = (v) => { v = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; // also blocks spreadsheet formulas
    const rows = [["Date", "Time (CT)", "Student", "Email", "Level", "Length (min)", "Mode", "Type", "Status", "Price", "Notes"]].concat(D.bookings.map((b) => [b.date, b.time, b.name, b.email, b.level || "", b.len, b.mode === "offline" ? "in person" : "online", b.kind, b.status, b.price_cents ? (b.price_cents / 100).toFixed(2) : "0", b.notes || ""]));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = "royal-fork-lessons-" + new Date().toISOString().slice(0, 10) + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const longDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const kindTxt = (b) => b.kind === "member" ? "Membership class" : b.kind === "makeup" ? "Make-up class" : "Single lesson, " + money(b.price_cents);
  const stTxt = (b) => ({ requested: "New request", confirmed: b.kind === "single" ? "Accepted, waiting for payment" : "Accepted", paid: "Paid", done: "Done", canceled: "Canceled" }[b.status] || b.status);
  const stClass = (b) => b.status === "confirmed" && b.kind !== "single" ? "paid" : b.status;
  async function act(id, action) {
    let reason;
    if (action === "cancel") { reason = prompt("Reason for canceling (the student sees this):", "Canceled by the coach"); if (reason === null) return; }
    if (action === "decline") { reason = prompt("Reason for declining (the student sees this):", "The coach is not available at that time"); if (reason === null) return; }
    try { const r = await call("/api/admin/booking", { id, action, reason }); say(r.refunded ? "Canceled and refunded." : r.credit ? "Done. The student got a make-up class." : action === "accept" ? "Accepted. The student is told (when email is on)." : "Saved."); load(); } catch (e) { say(e.message); }
  }
  const actions = (b) => [
    b.status === "requested" && `<button class="btn btn-gold btn-sm" data-a="accept" data-id="${b.id}">Accept</button><button class="btn btn-ghost btn-sm" data-a="decline" data-id="${b.id}">Decline</button>`,
    b.status === "confirmed" && b.kind === "single" && `<button class="btn btn-ghost btn-sm" data-a="paid" data-id="${b.id}">Mark paid</button>`,
    ["confirmed", "paid"].includes(b.status) && `<button class="btn btn-gold btn-sm" data-class="b${b.id}">Start class</button>`,
    ["confirmed", "paid"].includes(b.status) && `<button class="btn btn-ghost btn-sm" data-a="done" data-id="${b.id}">Mark done</button><button class="btn btn-ghost btn-sm" data-a="cancel" data-id="${b.id}">Cancel</button>`,
  ].filter(Boolean).join("");
  // open the online classroom as the coach (a signed link, good for 6 hours)
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-class]"); if (!b) return;
    if (!KEY) { window.open("class.html?room=" + encodeURIComponent(b.dataset.class), "_blank"); return; } // teacher account: the classroom knows you
    const w = window.open("about:blank", "_blank");
    try { const r = await call("/api/admin/class-token", { room: b.dataset.class }); const url = "class.html?room=" + r.room + "&t=" + r.t + "&e=" + r.e; if (w) w.location = url; else location.href = url; }
    catch (x) { if (w) w.close(); say(x.message); }
  });
  // homework: send puzzles to a student, see scores
  function drawHomework(d) {
    const hw = d.homework || [], qz = d.quizzes || [];
    byId("hwTable").innerHTML = "<tr><th>Student</th><th>Homework</th><th>Score</th></tr>" + (hw.length ? hw.map((h) => "<tr><td>" + esc(h.name) + "<br><small>" + esc(h.email) + "</small></td><td>" + esc(h.title) + "<br><small>" + (h.created || "").slice(0, 10) + "</small></td><td>" + (h.done ? "<b>" + h.score + " / " + h.total + "</b>" : h.answered + " of " + h.total + " done") + "</td></tr>").join("") : '<tr><td colspan="3"><small>No homework sent yet.</small></td></tr>');
    byId("qzTable").innerHTML = "<tr><th>Student</th><th>Class quiz</th><th>Score</th></tr>" + (qz.length ? qz.map((q) => "<tr><td>" + esc(q.name) + "</td><td>" + esc(q.title) + "<br><small>" + (q.at || "").slice(0, 10) + "</small></td><td><b>" + q.score + " / " + q.total + "</b></td></tr>").join("") : '<tr><td colspan="3"><small>Quiz scores from online classes show here.</small></td></tr>');
  }
  const hwForm = byId("hwForm");
  if (hwForm) hwForm.addEventListener("submit", async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(hwForm).entries());
    try { const r = await call("/api/admin/assign", f); say("Homework sent to " + r.name + ": " + r.total + " puzzles."); hwForm.reset(); load(); } catch (x) { say(x.message); }
  });
  // lesson videos: the coach's own YouTube videos in place of the board videos
  let LV = null;
  async function loadVideos() {
    const tb = byId("lvTable"); if (!tb) return;
    try { LV = await call("/api/admin/lesson-videos"); } catch (e) { return; }
    const cs = byId("lvCourse"), keep = cs.value;
    cs.innerHTML = LV.courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join(""); if (keep) cs.value = keep;
    fillLessons();
    tb.innerHTML = LV.videos.length ? `<tr><th>Course</th><th>Lesson</th><th>Video</th><th></th></tr>` + LV.videos.map((v) => { const c = LV.courses.find((x) => x.id === v.course); return `<tr><td>${esc(c ? c.title : v.course)}</td><td>${v.lesson + 1}. ${esc(c ? c.lessons[v.lesson] || "" : "")}</td><td><a href="https://youtu.be/${encodeURIComponent(v.yt)}" target="_blank" rel="noopener">youtu.be/${esc(v.yt)}</a></td><td><button class="btn btn-ghost btn-sm" type="button" data-lvdel="${v.course}|${v.lesson}">Remove</button></td></tr>`; }).join("") : `<tr><td class="muted">No videos of your own yet. Students see the board videos.</td></tr>`;
    tb.querySelectorAll("[data-lvdel]").forEach((b) => (b.onclick = async () => { const [course, lesson] = b.dataset.lvdel.split("|"); try { await call("/api/admin/lesson-video", { course, lesson: +lesson, url: "" }); say("Video removed. That lesson shows the board video again."); loadVideos(); } catch (x) { say(x.message); } }));
  }
  function fillLessons() { const c = LV && LV.courses.find((x) => x.id === byId("lvCourse").value); byId("lvLesson").innerHTML = c ? c.lessons.map((t, i) => `<option value="${i}">${i + 1}. ${esc(t)}</option>`).join("") : ""; }
  if (byId("lvCourse")) byId("lvCourse").onchange = fillLessons;
  if (byId("lvForm")) byId("lvForm").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(byId("lvForm")).entries());
    try { const r = await call("/api/admin/lesson-video", { course: f.course, lesson: +f.lesson, url: f.url }); say(r.removed ? "Video removed. That lesson shows the board video again." : "Saved. The lesson now plays your video."); byId("lvForm").url.value = ""; loadVideos(); } catch (x) { say(x.message); }
  });
  const wire = (el) => el.querySelectorAll("[data-a]").forEach((x) => (x.onclick = () => act(+x.dataset.id, x.dataset.a)));
  function drawDash() {
    const t = today(), live = D.bookings.filter((b) => b.status !== "canceled"), up = live.filter((b) => b.date >= t && b.status !== "done");
    const req = up.filter((b) => b.status === "requested"), unpaid = up.filter((b) => b.status === "confirmed" && b.kind === "single");
    const members = D.users.filter((u) => u.plan !== "none" && u.plan_until && u.plan_until >= t);
    const month = t.slice(0, 7), thisMonth = live.filter((b) => b.date.startsWith(month));
    byId("stats").innerHTML = [["New requests", req.length, req.length ? "hot" : ""], ["Upcoming classes", up.length, ""], ["Waiting for payment", unpaid.length, ""], ["Classes this month", thisMonth.length, ""], ["Members", members.length, ""], ["Students", D.users.length, ""]]
      .map(([l, n, c]) => `<div class="stat ${c}"><b>${n}</b><span>${l}</span></div>`).join("");
    const nx = up.filter((b) => b.status !== "requested")[0];
    byId("nextCard").innerHTML = nx ? `<p class="eyebrow">Next class</p><h2>${longDay(nx.date)}</h2><p class="next-time">${fmtT(nx.time)} CT, ${nx.len === 60 ? "1 hour" : "30 minutes"} ${nx.mode === "offline" ? "in person" : "online"}</p>
      <p><b>${esc(nx.name)}</b> <small class="muted">${esc(nx.email)}</small></p><p class="muted">${kindTxt(nx)}. ${stTxt(nx)}.${nx.notes ? " Notes: " + esc(nx.notes) : ""}</p><div class="inline-form">${actions(nx)}</div>`
      : `<p class="eyebrow">Next class</p><h2>Nothing booked yet</h2><p class="muted">Accepted classes show up here. Share your booking page so students can pick a weekend day.</p>`;
    byId("reqList").innerHTML = req.length ? req.map((b) => `<div class="req"><div><b>${esc(b.name)}</b><small>${longDay(b.date)}, ${fmtT(b.time)} CT. ${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}. ${kindTxt(b)}.${b.level ? " Level: " + esc(b.level) + "." : ""}${b.notes ? " " + esc(b.notes) : ""}</small></div><div class="inline-form">${actions(b)}</div></div>`).join("")
      : `<p class="muted">No new requests. You are all caught up.</p>`;
    wire(byId("nextCard")); wire(byId("reqList"));
    drawCal();
  }
  function drawCal() {
    const t = today(); calMonth = calMonth || t.slice(0, 7);
    const [y, m] = calMonth.split("-").map(Number), first = new Date(Date.UTC(y, m - 1, 1)), count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    byId("ccTitle").textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    const live = D.bookings.filter((b) => b.status !== "canceled"), blocked = Object.fromEntries(D.blocked.map((x) => [x.date, x.reason]));
    let h = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w, i) => `<span class="cal-wd${i === 0 || i === 6 ? " we" : ""}">${w}</span>`).join("");
    for (let i = 0; i < first.getUTCDay(); i++) h += `<div class="cc-day blank"></div>`;
    for (let n = 1; n <= count; n++) {
      const date = `${calMonth}-${String(n).padStart(2, "0")}`, wd = new Date(date + "T00:00:00Z").getUTCDay(), we = wd === 0 || wd === 6;
      const items = live.filter((b) => b.date === date).map((b) => `<button class="cc-item st-${stClass(b)}" data-b="${b.id}"><b>${fmtT(b.time)}</b> ${esc(b.name.split(" ")[0])}</button>`).join("")
        + D.masters.filter((x) => x.date === date && x.status !== "canceled").map((x) => `<span class="cc-item st-master"><b>${fmtT(x.time)}</b> ${esc(x.title)} (${x.going})</span>`).join("");
      h += `<div class="cc-day${we ? " we" : " wk"}${date === t ? " today" : ""}${date < t ? " past" : ""}"><span class="cc-n">${n}</span>${blocked[date] !== undefined ? `<span class="cc-off">Day off</span>` : ""}${items}</div>`;
    }
    byId("coachCal").innerHTML = h;
    byId("coachCal").querySelectorAll("[data-b]").forEach((x) => (x.onclick = () => showClass(+x.dataset.b)));
  }
  function showClass(id) {
    const b = D.bookings.find((x) => x.id === id), el = byId("classDetail");
    el.hidden = false;
    el.innerHTML = `<div class="cd-head"><div><p class="eyebrow">${stTxt(b)}</p><h3>${longDay(b.date)}, ${fmtT(b.time)} CT</h3></div><button class="link-btn" id="cdClose">Close</button></div>
      <dl class="cd"><dt>Student</dt><dd>${esc(b.name)}<br><small>${esc(b.email)}</small></dd><dt>Lesson</dt><dd>${b.len === 60 ? "1 hour" : "30 minutes"}, ${b.mode === "offline" ? "in person" : "online"}</dd><dt>Type</dt><dd>${kindTxt(b)}</dd>${b.level ? `<dt>Level</dt><dd>${esc(b.level)}</dd>` : ""}
      ${b.payBy && ["requested", "confirmed"].includes(b.status) ? `<dt>Pay by</dt><dd>${longDay(b.payBy.date)}, ${fmtT(b.payBy.time)} CT</dd>` : ""}${b.notes ? `<dt>Notes</dt><dd>${esc(b.notes)}</dd>` : ""}</dl>
      <div class="inline-form">${actions(b)}</div>`;
    wire(el); byId("cdClose").onclick = () => (el.hidden = true);
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  byId("ccPrev").onclick = () => { const [y, m] = calMonth.split("-").map(Number), d = new Date(Date.UTC(y, m - 2, 1)); calMonth = d.toISOString().slice(0, 7); drawCal(); };
  byId("ccNext").onclick = () => { const [y, m] = calMonth.split("-").map(Number), d = new Date(Date.UTC(y, m, 1)); calMonth = d.toISOString().slice(0, 7); drawCal(); };
  async function load(quiet) {
    let d;
    try { d = await call("/api/admin/overview"); } catch (e) { if (!quiet) byId("keyErr").textContent = e.message; byId("adminBody").hidden = true; byId("keyPanel").hidden = false; return; }
    if (KEY) sessionStorage.setItem("rf-admin", KEY);
    if (!byId("whoBar")) call("/api/admin/whoami").then((w) => { if (!w.teacher) return; const p = document.createElement("p"); p.id = "whoBar"; p.className = "who-bar"; p.innerHTML = `Signed in as <b>${esc(w.teacher.name)}</b>${w.teacher.title ? " (" + esc(w.teacher.title) + ")" : ""}`; document.querySelector(".app-head").appendChild(p); }).catch(() => {});
    byId("keyPanel").hidden = true; byId("adminBody").hidden = false;
    if (!LV) loadVideos();
    D = d; drawDash(); drawHomework(d);
    const live = d.bookings.filter((b) => b.status !== "canceled");
    byId("bkTable").innerHTML = `<tr><th>When (CT)</th><th>Student</th><th>Lesson</th><th>Status</th><th></th></tr>` + (live.length ? live.map((b) => `<tr>
      <td>${esc(b.date)}<br><small>${fmtT(b.time)}</small></td><td>${esc(b.name)}<br><small>${esc(b.email)}</small>${b.level ? `<br><small class="lvl-chip">${esc(b.level)}</small>` : ""}${b.teacher ? `<br><small>Teacher: ${esc(b.teacher)}</small>` : ""}</td>
      <td>${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}<br><small>${b.kind}${b.price_cents ? ", " + money(b.price_cents) : ""}${b.notes ? ": " + esc(b.notes) : ""}</small></td>
      <td>${esc({ requested: "new request", confirmed: b.kind === "single" ? "accepted, not paid" : "accepted" }[b.status] || b.status)}${b.payBy && ["requested", "confirmed"].includes(b.status) ? `<br><small>pay by ${esc(b.payBy.date)} ${fmtT(b.payBy.time)}</small>` : ""}</td><td><div class="inline-form">
        ${b.status === "requested" ? `<button class="btn btn-gold btn-sm" data-act="accept" data-id="${b.id}">Accept</button><button class="btn btn-ghost btn-sm" data-act="decline" data-id="${b.id}">Decline</button>` : ""}
        ${b.status === "confirmed" && b.kind === "single" ? `<button class="btn btn-ghost btn-sm" data-act="paid" data-id="${b.id}">Mark paid</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-gold btn-sm" data-class="b${b.id}">Start class</button><button class="btn btn-ghost btn-sm" data-act="done" data-id="${b.id}">Done</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${b.id}">Cancel</button>` : ""}</div></td></tr>`).join("") : `<tr><td colspan="5"><small>No upcoming lessons.</small></td></tr>`);
    byId("bkTable").querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
      let reason;
      if (b.dataset.act === "cancel") { reason = prompt("Reason for canceling (the student sees this):", "Canceled by the coach"); if (reason === null) return; }
      if (b.dataset.act === "decline") { reason = prompt("Reason for declining (the student sees this):", "The coach is not available at that time"); if (reason === null) return; }
      try { const r = await call("/api/admin/booking", { id: +b.dataset.id, action: b.dataset.act, reason }); say(r.refunded ? "Canceled and refunded." : r.credit ? "Done. The student got a make-up class." : b.dataset.act === "accept" ? "Accepted. The student is told (when email is on)." : "Saved."); load(); } catch (e) { say(e.message); }
    }));
    const req = live.filter((b) => b.status === "requested").length;
    byId("reqCount").textContent = req ? req + " new" : "";
    byId("mcTable").innerHTML = `<tr><th>Master class</th><th>When (CT)</th><th>Coming</th><th>Status</th><th></th></tr>` + (d.masters.length ? d.masters.map((m) => `<tr><td>${esc(m.title)}<br><small>${esc(m.details || "")}</small></td><td>${esc(m.date)}<br><small>${fmtT(m.time)}, ${m.len} min</small></td><td>${m.going}<br><small>${esc(m.who || "")}</small></td><td>${esc(m.status)}</td><td>${m.status === "planned" ? `<button class="btn btn-gold btn-sm" data-class="m${m.id}">Start class</button> <button class="btn btn-ghost btn-sm" data-mc="${m.id}">Cancel</button>` : ""}</td></tr>`).join("") : `<tr><td colspan="5"><small>No master classes yet.</small></td></tr>`);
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
  load(!KEY); // a teacher account opens it straight away; otherwise it asks how to sign in
})();
