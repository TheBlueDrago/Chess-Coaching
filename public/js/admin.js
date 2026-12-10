// Coach tools: needs the coach key (the ADMIN_KEY secret in Cloudflare).
(function () {
  let KEY = sessionStorage.getItem("rf-admin") || "";
  const call = async (path, data) => {
    const r = await fetch(path, { method: data ? "POST" : "GET", headers: { "x-admin-key": KEY, "content-type": "application/json" }, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Something went wrong.");
    return j;
  };
  let sayT; // a short message that pops up at the bottom of the screen, so it is seen wherever the coach is on the page
  const say = (t) => { const m = byId("adminMsg"); m.textContent = t; m.classList.toggle("show", !!t); clearTimeout(sayT); if (t) sayT = setTimeout(() => m.classList.remove("show"), 6000); };
  const fmtT = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  // quick lines for the practice plan box (tap to add, then edit)
  const PLAN_CHIPS = ["10 puzzles a day on the Puzzles page.", "Review the opening line we played.", "Play one slow game (15 minutes or more) and bring it to the next lesson.", "Practice the endgame we covered.", "Finish the homework puzzles I sent.", "Watch one lesson in the course."];
  let hwNext = +new URLSearchParams(location.search).get("hw") || null; // from the classroom: give homework to this lesson's student
  const baseTitle = document.title; let lastReq = null;
  let D = null, calMonth = null, planNext = +new URLSearchParams(location.search).get("plan") || null; // planNext: open the plan box for this lesson after it is marked done
  byId("csvBtn").onclick = () => {
    if (!D) return;
    const q = (v) => { v = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; // also blocks spreadsheet formulas
    const rows = [["Date", "Time (CT)", "Student", "Age", "Parent", "Parent phone", "Email", "Level", "Length (min)", "Mode", "Type", "Status", "Price", "Notes", "Practice plan"]].concat(D.bookings.map((b) => [b.date, b.time, b.student_name || b.name, b.student_age || "", b.parent_name || "", b.parent_phone || "", b.email, b.level || "", b.len, b.mode === "offline" ? "in person" : "online", b.kind, b.status, b.price_cents ? (b.price_cents / 100).toFixed(2) : "0", b.notes || "", b.plan || ""]));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = "royal-fork-lessons-" + new Date().toISOString().slice(0, 10) + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const shortDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) + (d.slice(0, 4) !== String(new Date().getFullYear()) ? ", " + d.slice(0, 4) : "");
  const longDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const kindTxt = (b) => b.kind === "member" ? "Membership class" : b.kind === "makeup" ? "Make-up class" : "Single lesson, " + money(b.price_cents);
  const stTxt = (b) => ({ requested: "New request", confirmed: b.kind === "single" ? "Accepted, waiting for payment" : "Accepted", paid: "Paid", done: "Done", canceled: "Canceled" }[b.status] || b.status);
  const stClass = (b) => b.status === "confirmed" && b.kind !== "single" ? "paid" : b.status;
  async function act(id, action) {
    let reason;
    if (action === "cancel") { reason = prompt("Reason for canceling (the student sees this):", "Canceled by the coach"); if (reason === null) return; }
    if (action === "decline") { reason = prompt("Reason for declining (the student sees this):", "The coach is not available at that time"); if (reason === null) return; }
    try { const r = await call("/api/admin/booking", { id, action, reason }); say(r.refunded ? "Canceled and refunded." : r.credit ? "Done. The student got a make-up class." : action === "accept" ? "Accepted. The student is told (when email is on)." : action === "done" ? (planNext = id, "Marked done. Write the practice plan for the family below.") : "Saved."); load(); } catch (e) { say(e.message); }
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
    byId("hwTable").innerHTML = "<tr><th>Student</th><th>Homework</th><th>Score</th></tr>" + (hw.length ? hw.map((h) => "<tr><td>" + esc(h.name) + "<br><small>" + esc(h.email) + "</small></td><td>" + esc(h.title) + "<br><small>" + (h.created || "").slice(0, 10) + (h.due ? ", due " + esc(h.due) : "") + "</small></td><td>" + (h.done ? "<b>" + h.score + " / " + h.total + "</b>" : h.answered + " of " + h.total + " done") + "</td></tr>").join("") : '<tr><td colspan="3"><small>No homework sent yet.</small></td></tr>');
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
    const noPlan = live.filter((b) => b.status === "done" && !b.plan).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)); // newest first
    const month = t.slice(0, 7), thisMonth = live.filter((b) => b.date.startsWith(month));
    byId("stats").innerHTML = [["New requests", req.length, req.length ? "hot" : ""], ["Upcoming classes", up.length, ""], ["Waiting for payment", unpaid.length, ""], ["Classes this month", thisMonth.length, ""], ["Members", members.length, ""], ["Students", D.users.length, ""]]
      .map(([l, n, c]) => `<div class="stat ${c}"><b>${n}</b><span>${l}</span></div>`).join("");
    const nx = up.filter((b) => b.status !== "requested")[0];
    byId("nextCard").innerHTML = nx ? `<p class="eyebrow">Next class</p><h2>${longDay(nx.date)}</h2><p class="next-time">${fmtT(nx.time)} CT, ${nx.len === 60 ? "1 hour" : "30 minutes"} ${nx.mode === "offline" ? "in person" : "online"}</p>
      <p><button class="link-btn stu-open" data-student="${nx.user_id}">${esc(nx.student_name || nx.name)}</button>${nx.student_age ? ` <small class="muted">(age ${nx.student_age})</small>` : ""} <small class="muted">${esc(nx.email)}</small></p><p class="muted">${kindTxt(nx)}. ${stTxt(nx)}.${nx.notes ? " Notes: " + esc(nx.notes) : ""}</p>${nx.last_plan ? `<div class="bk-plan last-plan"><b>Plan from the last lesson</b><p>${esc(nx.last_plan)}</p></div>` : ""}${nx.coach_notes ? `<div class="bk-plan last-plan"><b>Your notes about this student</b><p>${esc(nx.coach_notes.length > 300 ? nx.coach_notes.slice(0, 300) + "..." : nx.coach_notes)}</p></div>` : ""}<div class="inline-form">${actions(nx)}<button class="btn btn-ghost btn-sm" data-plan-go="${nx.id}">${nx.plan ? "Edit plan" : "Write plan"}</button></div>`
      : `<p class="eyebrow">Next class</p><h2>Nothing booked yet</h2><p class="muted">Accepted classes show up here. Share your booking page so students can pick a weekend day.</p>`;
    byId("reqList").innerHTML = req.length ? req.map((b) => `<div class="req"><div><b>${esc(b.student_name || b.name)}</b>${b.student_age ? ` <small class="muted" style="display:inline">(age ${b.student_age})</small>` : ""}<small>${longDay(b.date)}, ${fmtT(b.time)} CT. ${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}. ${kindTxt(b)}.${b.level ? " Level: " + esc(b.level) + "." : ""}${b.notes ? " " + esc(b.notes) : ""}</small></div><div class="inline-form">${actions(b)}</div></div>`).join("")
      : `<p class="muted">No new requests.${noPlan.length ? "" : " You are all caught up."}</p>`;
    { // homework past its due date and not finished
      const todayCT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
      const late = (D.homework || []).filter((h) => h.due && !h.done && h.due < todayCT);
      if (late.length) byId("reqList").insertAdjacentHTML("beforeend", `<div class="req plan-todo"><div><b>${late.length} homework${late.length === 1 ? " is" : "s are"} past due</b><small>${late.slice(0, 4).map((h) => esc(h.name) + ": " + esc(h.title) + ", " + h.answered + " of " + h.total + " done").join("; ")}${late.length > 4 ? "; ..." : ""}</small></div><div class="inline-form"><button class="btn btn-ghost btn-sm" type="button" data-go-hw>See homework</button></div></div>`);
    }
    if (noPlan.length) byId("reqList").insertAdjacentHTML("beforeend", `<div class="req plan-todo"><div><b>${noPlan.length} finished lesson${noPlan.length === 1 ? "" : "s"} without a practice plan</b><small>${noPlan.slice(0, 4).map((b) => esc(b.student_name || b.name) + ", " + longDay(b.date)).join("; ")}${noPlan.length > 4 ? "; ..." : ""}</small></div><div class="inline-form"><button class="btn btn-gold btn-sm" data-plan-go="${noPlan[0].id}">Write plan</button></div></div>`);
    [byId("reqList"), byId("nextCard")].forEach((box) => box.querySelectorAll("[data-plan-go]").forEach((x) => (x.onclick = () => { const pb = byId("bkTable").querySelector(`[data-plan="${x.dataset.planGo}"]`); if (!pb) return; if (!(pb.closest("tr").nextElementSibling || {}).classList?.contains("plan-row")) pb.click(); pb.closest("tr").scrollIntoView({ block: "center", behavior: "smooth" }); })));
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
      <dl class="cd"><dt>Student</dt><dd><button class="link-btn stu-open" data-student="${b.user_id}">${esc(b.student_name || b.name)}</button>${b.student_name && b.student_name !== b.name ? ` <small>(account: ${esc(b.name)})</small>` : ""}<br><small>${esc(b.email)}</small></dd><dt>Lesson</dt><dd>${b.len === 60 ? "1 hour" : "30 minutes"}, ${b.mode === "offline" ? "in person" : "online"}</dd><dt>Type</dt><dd>${kindTxt(b)}</dd>${b.level ? `<dt>Level</dt><dd>${esc(b.level)}</dd>` : ""}
      ${b.payBy && ["requested", "confirmed"].includes(b.status) ? `<dt>Pay by</dt><dd>${longDay(b.payBy.date)}, ${fmtT(b.payBy.time)} CT</dd>` : ""}${b.notes ? `<dt>Notes</dt><dd>${esc(b.notes)}</dd>` : ""}</dl>
      <div class="inline-form">${actions(b)}</div>`;
    wire(el); byId("cdClose").onclick = () => (el.hidden = true);
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  byId("ccPrev").onclick = () => { const [y, m] = calMonth.split("-").map(Number), d = new Date(Date.UTC(y, m - 2, 1)); calMonth = d.toISOString().slice(0, 7); drawCal(); };
  byId("ccNext").onclick = () => { const [y, m] = calMonth.split("-").map(Number), d = new Date(Date.UTC(y, m, 1)); calMonth = d.toISOString().slice(0, 7); drawCal(); };
  // who is signed in: their own times, profile and password; owner-only tools hidden for the others
  let W = null;
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const half = () => { const o = []; for (let m = 6 * 60; m <= 22 * 60; m += 30) { const t = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); o.push(`<option value="${t}">${fmtT(t)}</option>`); } return o.join(""); };
  function linkRow(l) {
    const d = document.createElement("div"); d.className = "inline-form link-row";
    d.innerHTML = `<input class="lk-label" placeholder="Name, like Chess.com" maxlength="40" value="${esc(l.label || "")}" aria-label="Link name"><input class="lk-url" placeholder="https://..." maxlength="300" value="${esc(l.url || "")}" aria-label="Link address"><button type="button" class="link-btn">Remove</button>`;
    d.querySelector("button").onclick = () => d.remove(); byId("pfLinks").appendChild(d);
  }
  function setupWho(w) {
    W = w;
    document.querySelectorAll("[data-boss]").forEach((el) => (el.hidden = !w.boss));
    if (!w.teacher) return;
    const t = w.teacher, p = document.createElement("p"); p.id = "whoBar"; p.className = "who-bar";
    p.innerHTML = `Signed in as <b>${esc(t.name)}</b>${t.title ? " (" + esc(t.title) + ")" : ""}`; document.querySelector(".app-head").appendChild(p);
    document.querySelectorAll("[data-teacher]").forEach((el) => (el.hidden = false));
    byId("dayChecks").innerHTML = DAYS.map((n, i) => `<label class="day-chk"><input type="checkbox" value="${i}"${t.days.includes(i) ? " checked" : ""}><span>${n}</span></label>`).join("");
    byId("avFrom").innerHTML = byId("avTo").innerHTML = half();
    [byId("avFrom").value, byId("avTo").value] = t.hours.split("-");
    byId("pfBio").value = t.bio || ""; byId("pfLinks").innerHTML = ""; (t.links.length ? t.links : [{}]).forEach(linkRow);
    if (t.startPw && !sessionStorage.getItem("rf-pw-later")) openPw(true);
  }
  function openPw(first) {
    byId("pwWhy").textContent = first ? "You signed in with the starting password. Pick your own so only you can open your dashboard." : "Pick a new password for your teacher account.";
    byId("pwErr").textContent = ""; byId("pwNew").value = byId("pwNew2").value = "";
    const dlg = byId("pwDialog"); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  byId("pwOpen").onclick = () => openPw(false);
  byId("pwLater").onclick = (e) => { e.preventDefault(); sessionStorage.setItem("rf-pw-later", "1"); byId("pwDialog").close(); };
  byId("pwForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = byId("pwNew").value, b = byId("pwNew2").value, er = byId("pwErr");
    if (a.length < 8) return (er.textContent = "Use at least 8 characters.");
    if (a !== b) return (er.textContent = "The two passwords are not the same.");
    try { await call("/api/admin/password", { password: a }); byId("pwDialog").close(); say("Your new password is saved. Use it next time you sign in."); if (W && W.teacher) W.teacher.startPw = false; }
    catch (x) { er.textContent = x.message; }
  });
  byId("pfAdd").onclick = () => linkRow({});
  byId("availForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const days = [...byId("dayChecks").querySelectorAll("input:checked")].map((x) => +x.value);
    try { await call("/api/admin/availability", { days, hours: byId("avFrom").value + "-" + byId("avTo").value }); say("Your times are saved. Students now see them when they book you."); } catch (x) { say(x.message); }
  });
  byId("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const links = [...byId("pfLinks").querySelectorAll(".link-row")].map((r) => ({ label: r.querySelector(".lk-label").value.trim(), url: r.querySelector(".lk-url").value.trim() })).filter((l) => l.label || l.url);
    try { await call("/api/admin/profile", { bio: byId("pfBio").value, links }); say("Your profile is saved."); } catch (x) { say(x.message); }
  });
  // maintenance passes (owner only)
  // owner only: which launch steps are done
  async function loadLaunch() {
    try {
      const r = await call("/api/admin/checklist");
      const items = r.items.concat([{ name: "WhatsApp group link for in-person lessons", done: !!(window.SITE && SITE.whatsapp), how: "put the link in public/js/config.js (whatsapp)" }]);
      const left = items.filter((x) => !x.done).length;
      byId("launchList").innerHTML = items.map((x) => `<li class="${x.done ? "done" : "todo"}"><span class="lc-mark">${x.done ? "Done" : "To do"}</span><div><b>${esc(x.name)}</b>${x.done ? "" : `<small><code>${esc(x.how)}</code></small>`}</div></li>`).join("")
        + `<li class="${r.maintenance ? "todo" : "done"}"><span class="lc-mark">${r.maintenance ? "On" : "Off"}</span><div><b>Maintenance mode</b><small>${r.maintenance ? "The public sees the maintenance page. Turn it off only when the steps above are done." : "The site is open to everyone."}</small></div></li>`;
      byId("launchPanel").querySelector("h2").textContent = left ? `Launch checklist: ${left} to do` : "Launch checklist: all done";
    } catch (e) { byId("launchList").innerHTML = `<li>${esc(e.message)}</li>`; }
  }
  async function loadPasses() {
    try {
      const r = await call("/api/admin/passes");
      byId("passInfo").innerHTML = (r.maintenance ? "The site is <b>closed for maintenance</b> right now. " : "The site is <b>open to everyone</b> right now. ") + `<b>${r.passes}</b> browser${r.passes === 1 ? " has" : "s have"} a pass.`;
    } catch (e) { byId("passInfo").textContent = e.message; }
  }
  byId("passRevoke").onclick = async () => {
    if (!confirm("Take back every pass? Everyone except signed-in coaches will see the maintenance page until they type the admin key again.")) return;
    try { const r = await call("/api/admin/passes/revoke", {}); byId("passMsg").textContent = `Done: took back ${r.removed} pass${r.removed === 1 ? "" : "es"}.`; loadPasses(); }
    catch (e) { byId("passMsg").textContent = e.message; }
  };
  // the lessons table shows upcoming lessons first; Past and All are a click away
  const todayCT = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  let bkF = "up";
  function bkShow(f) {
    if (f) bkF = f;
    byId("bkFilter").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.f === bkF));
    const rows = [...byId("bkTable").querySelectorAll("tr[data-when]")];
    rows.forEach((tr) => (tr.hidden = bkF !== "all" && tr.dataset.when !== bkF));
    let empty = byId("bkEmpty"); if (!empty) { empty = document.createElement("p"); empty.id = "bkEmpty"; empty.className = "muted"; byId("bkTable").parentElement.after(empty); }
    empty.textContent = rows.length && rows.every((tr) => tr.hidden) ? (bkF === "up" ? "No upcoming lessons. Past lessons are under Past." : "No past lessons in the last two weeks.") : "";
  }
  byId("bkFilter").addEventListener("click", (e) => { const b = e.target.closest("button[data-f]"); if (b) bkShow(b.dataset.f); });
  async function load(quiet) {
    let d;
    try { d = await call("/api/admin/overview"); } catch (e) { if (!quiet) byId("keyErr").textContent = e.message; byId("adminBody").hidden = true; byId("keyPanel").hidden = false; return; }
    if (KEY) sessionStorage.setItem("rf-admin", KEY);
    if (!W) call("/api/admin/whoami").then(setupWho).catch(() => {});
    byId("keyPanel").hidden = true; byId("adminBody").hidden = false;
    if (!LV && d.boss) loadVideos();
    if (d.boss) { loadPasses(); loadLaunch(); }
    D = d; drawDash(); drawHomework(d);
    if (hwNext) { // from the classroom's Give homework: fill the form for that lesson's student
      const bk = (d.bookings || []).find((x) => x.id === hwNext), fm = byId("hwForm"); hwNext = null;
      if (bk && fm) { fm.elements.email.value = bk.email || ""; if (bk.student_name) fm.elements.note.placeholder = "Note for " + bk.student_name; const nextBk = (d.bookings || []).filter((x) => x.user_id === bk.user_id && x.id !== bk.id && ["requested", "confirmed", "paid"].includes(x.status) && (x.date + x.time) > (bk.date + bk.time)).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0]; if (nextBk) fm.elements.due.value = nextBk.date; setTimeout(() => { fm.scrollIntoView({ block: "center", behavior: "smooth" }); fm.elements.title.focus(); }, 300); }
    }
    const live = d.bookings.filter((b) => b.status !== "canceled");
    byId("bkTable").innerHTML = `<tr><th>When (CT)</th><th>Student</th><th>Lesson</th><th>Status</th><th></th></tr>` + (live.length ? live.map((b) => `<tr data-when="${b.date >= todayCT() ? "up" : "past"}">
      <td style="white-space:nowrap">${shortDay(b.date)}<br><small>${fmtT(b.time)}</small></td><td><button class="link-btn stu-open" data-student="${b.user_id}">${esc(b.student_name || b.name)}</button>${b.student_age ? ` <small>(age ${b.student_age})</small>` : ""}<br><small>${esc(b.email)}</small>${b.parent_name ? `<br><small>Parent: ${esc(b.parent_name)}, <a href="tel:${esc(b.parent_phone.replace(/[^0-9+]/g, ""))}">${esc(b.parent_phone)}</a></small>` : ""}${b.level ? `<br><small class="lvl-chip">${esc(b.level)}</small>` : ""}${b.teacher ? `<br><small>Teacher: ${esc(b.teacher)}</small>` : ""}</td>
      <td>${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}<br><small>${b.kind}${b.price_cents ? ", " + money(b.price_cents) : ""}${b.notes ? ": " + esc(b.notes) : ""}</small></td>
      <td>${esc(((t) => t[0].toUpperCase() + t.slice(1))({ requested: "new request", confirmed: b.kind === "single" ? "accepted, not paid" : "accepted" }[b.status] || b.status))}${b.payBy && ["requested", "confirmed"].includes(b.status) ? `<br><small>pay by ${esc(b.payBy.date)} ${fmtT(b.payBy.time)}</small>` : ""}</td><td><div class="inline-form">
        ${b.status === "requested" ? `<button class="btn btn-gold btn-sm" data-act="accept" data-id="${b.id}">Accept</button><button class="btn btn-ghost btn-sm" data-act="decline" data-id="${b.id}">Decline</button>` : ""}
        ${b.status === "confirmed" && b.kind === "single" ? `<button class="btn btn-ghost btn-sm" data-act="paid" data-id="${b.id}">Mark paid</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-gold btn-sm" data-class="b${b.id}">Start class</button><button class="btn btn-ghost btn-sm" data-act="done" data-id="${b.id}">Done</button>` : ""}
        ${["confirmed", "paid"].includes(b.status) ? `<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${b.id}">Cancel</button>` : ""}
        ${["confirmed", "paid", "done"].includes(b.status) ? `<button class="btn btn-ghost btn-sm" data-plan="${b.id}">${b.plan ? "Edit plan" : "Write plan"}</button>` : ""}</div>${b.plan ? `<small class="plan-saved">Plan: ${esc(b.plan.length > 90 ? b.plan.slice(0, 90) + "..." : b.plan)}</small>` : !b.plan && b.last_plan && b.status !== "done" ? `<small class="plan-saved">Last plan: ${esc(b.last_plan.length > 90 ? b.last_plan.slice(0, 90) + "..." : b.last_plan)}</small>` : ""}</td></tr>`).join("") : `<tr><td colspan="5"><small>No upcoming lessons.</small></td></tr>`);
    byId("bkTable").querySelectorAll("[data-plan]").forEach((btn) => (btn.onclick = () => {
      const tr = btn.closest("tr"), bk = live.find((x) => x.id === +btn.dataset.plan);
      if (tr.nextElementSibling && tr.nextElementSibling.classList.contains("plan-row")) return tr.nextElementSibling.remove();
      const row = document.createElement("tr"); row.className = "plan-row";
      row.innerHTML = `<td colspan="5"><label class="plan-label">Practice plan for ${esc(bk.student_name || bk.name)} (the family sees it on their account${bk.plan ? "" : " and gets it by email"})</label><textarea rows="4" maxlength="1500" placeholder="For example: 10 fork puzzles a day, review the Italian Game line we played, and play one 15 minute game before the next lesson.">${esc(bk.plan || "")}</textarea><div class="plan-chips">${PLAN_CHIPS.map((c) => `<button type="button" class="chip">${esc(c)}</button>`).join("")}</div><div class="inline"><button class="btn btn-gold btn-sm plan-save">Save plan</button><small class="plan-msg muted">Ctrl+Enter saves too.</small></div></td>`;
      tr.after(row); const ta = row.querySelector("textarea"); ta.focus();
      row.querySelectorAll(".plan-chips .chip").forEach((c) => (c.onclick = () => { ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, "") + "\n" : "") + c.textContent; ta.focus(); }));
      ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); row.querySelector(".plan-save").click(); } }); // Ctrl+Enter saves
      row.querySelector(".plan-save").onclick = async () => {
        try { await call("/api/admin/booking", { id: bk.id, action: "plan", plan: ta.value }); say(ta.value.trim() ? "Plan saved. The family sees it on their account." : "Plan removed."); load(true); }
        catch (e) { row.querySelector(".plan-msg").textContent = e.message; }
      };
    }));
    byId("bkTable").querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
      let reason;
      if (b.dataset.act === "cancel") { reason = prompt("Reason for canceling (the student sees this):", "Canceled by the coach"); if (reason === null) return; }
      if (b.dataset.act === "decline") { reason = prompt("Reason for declining (the student sees this):", "The coach is not available at that time"); if (reason === null) return; }
      try { const r = await call("/api/admin/booking", { id: +b.dataset.id, action: b.dataset.act, reason }); say(r.refunded ? "Canceled and refunded." : r.credit ? "Done. The student got a make-up class." : b.dataset.act === "accept" ? "Accepted. The student is told (when email is on)." : b.dataset.act === "done" ? (planNext = +b.dataset.id, "Marked done. Write the practice plan for the family below.") : "Saved."); load(); } catch (e) { say(e.message); }
    }));
    bkShow();
    if (planNext) { const pr = byId("bkTable").querySelector(`[data-plan="${planNext}"]`); if (pr && pr.closest("tr").hidden) bkShow("all"); }
    if (planNext) { const pb = byId("bkTable").querySelector(`[data-plan="${planNext}"]`); planNext = null; if (pb) { pb.click(); pb.closest("tr").scrollIntoView({ block: "center", behavior: "smooth" }); } }
    const req = live.filter((b) => b.status === "requested").length;
    byId("reqCount").textContent = req ? req + " new" : "";
    document.title = (req ? `(${req}) ` : "") + baseTitle;
    if (lastReq !== null && req > lastReq) say(req - lastReq === 1 ? "A new lesson request came in." : `${req - lastReq} new lesson requests came in.`);
    lastReq = req;
    const mcStatus = (m) => m.status === "proposed" ? `Waiting for ${esc((m.waitingFor || []).join(" and ") || "the coaches")}${m.agreedBy && m.agreedBy.length ? `<br><small>Agreed: ${esc(m.agreedBy.join(", "))}</small>` : ""}` : esc(m.status);
    const mcBtns = (m) => m.status === "planned" ? `<button class="btn btn-gold btn-sm" data-class="m${m.id}">Start class</button> <button class="btn btn-ghost btn-sm" data-mc="${m.id}">Cancel</button>`
      : m.status === "proposed" ? (m.iAgreed ? `<button class="btn btn-ghost btn-sm" data-mc="${m.id}">Take it back</button>` : `<button class="btn btn-gold btn-sm" data-agree="${m.id}">Agree to this date</button> <button class="btn btn-ghost btn-sm" data-mcno="${m.id}">Say no</button>`) : "";
    const mcLive = d.masters.filter((m) => m.status !== "canceled");
    byId("mcTable").innerHTML = `<tr><th>Master class</th><th>When (CT)</th><th>Coming</th><th>Status</th><th></th></tr>` + (mcLive.length ? mcLive.map((m) => `<tr${m.status === "proposed" && !m.iAgreed ? ` class="mc-ask"` : ""}><td>${esc(m.title)}<br><small>${esc(m.details || "")}</small></td><td>${esc(m.date)}<br><small>${fmtT(m.time)}, ${m.len} min</small></td><td>${m.going}<br><small>${esc(m.who || "")}</small>${m.came ? `<br><small class="mc-came">Came: ${esc(m.came)}</small>` : ""}</td><td>${mcStatus(m)}</td><td>${mcBtns(m)}</td></tr>`).join("") : `<tr><td colspan="5"><small>No master classes yet.</small></td></tr>`);
    byId("mcTable").querySelectorAll("[data-mc]").forEach((b) => (b.onclick = async () => { if (!confirm("Cancel this master class?")) return; await call("/api/admin/masterclass/cancel", { id: +b.dataset.mc }); load(); }));
    byId("mcTable").querySelectorAll("[data-mcno]").forEach((b) => (b.onclick = async () => { if (!confirm("Say no to this date? The other coach is told so they can suggest another one.")) return; await call("/api/admin/masterclass/cancel", { id: +b.dataset.mcno }); say("Told the other coach. They can suggest another date."); load(); }));
    byId("mcTable").querySelectorAll("[data-agree]").forEach((b) => (b.onclick = async () => { try { const r = await call("/api/admin/masterclass/agree", { id: +b.dataset.agree }); say(r.planned ? `Both coaches agreed. Announced to ${r.members} Master member(s)${r.sent ? `, ${r.sent} emailed` : ""}.` : "Agreed. Waiting for the other coach."); load(); } catch (x) { say(x.message); } }));
    byId("blockedList").innerHTML = d.blocked.length ? d.blocked.map((x) => `<div class="inline-form" style="margin-bottom:6px"><span>${esc(x.date)}: ${esc(x.reason || "")}</span><button class="link-btn" data-unblock="${x.date}">Open this day again</button></div>`).join("") : "";
    byId("blockedList").querySelectorAll("[data-unblock]").forEach((b) => (b.onclick = async () => { await call("/api/admin/block", { date: b.dataset.unblock, on: false }); load(); }));
    byId("userTable").innerHTML = `<tr><th>Student</th><th>Level</th><th>Lessons done</th><th>Membership</th><th>Make-up</th><th>Member games</th><th>Joined</th></tr>` + d.users.map((u) => `<tr><td><button class="link-btn stu-open" data-student="${u.id}">${esc(u.name)}</button><br><small>${esc(u.email)}</small></td>
      <td>${u.test_level || u.book_level ? esc(u.test_level || u.book_level) + (u.test_level ? "<br><small>assessment</small>" : "<br><small>when booking</small>") : "<small>not known yet</small>"}</td><td>${u.lessons_done || 0}</td>
      <td>${u.plan !== "none" && u.plan_until ? `${esc(u.plan)}<br><small>through ${esc(u.plan_until)}${u.stripe_sub ? ", card" : ""}</small>` : "<small>none</small>"}</td>
      <td><small>${u.makeup30} x 30 min, ${u.makeup60} x 1 hour</small></td><td><small>${u.games_played ? `${u.games_played} played, rating ${u.pvp_rating}` : "none yet"}</small><br><button class="link-btn" data-gamesoff="${u.id}" data-off="${u.pvp_off ? 0 : 1}">${u.pvp_off ? "Turned off: turn back on" : "Turn off"}</button></td><td><small>${esc((u.created_at || "").slice(0, 10))}</small></td></tr>`).join("");
    byId("userTable").querySelectorAll("[data-student]").forEach((b) => (b.onclick = () => openStudent(+b.dataset.student)));
    byId("userTable").querySelectorAll("[data-gamesoff]").forEach((b) => (b.onclick = async () => { const off = b.dataset.off === "1"; if (off && !confirm("Turn off games against other members for this student?")) return; await call("/api/admin/games-off", { id: +b.dataset.gamesoff, off }); say(off ? "Member games are off for this student." : "Member games are on again for this student."); load(); }));
    byId("liveGamesPanel").hidden = !(d.liveGames && d.liveGames.length);
    byId("liveGames").innerHTML = (d.liveGames || []).map((g) => `<div class="vs-seek"><span><b>${esc(g.white_name)}</b> vs <b>${esc(g.black_name)}</b></span><span>${esc(g.tc)}</span><a class="btn btn-ghost btn-sm" href="versus.html?g=${esc(g.id)}&watch=1" target="_blank" rel="noopener">Watch</a></div>`).join("");
    const setup = [d.stripe ? "" : "Online payment is off until the Stripe keys are added: mark single lessons paid by hand, and set memberships below.", d.email ? "" : "Emails are off until RESEND_API_KEY and COACH_EMAIL are added, so check this page for new requests."].filter(Boolean).join(" "); byId("setupNote").textContent = setup; byId("setupNote").hidden = !setup;
  }
  // one student's whole picture: lessons and plans, homework, quizzes, assessments, puzzles and member games
  const boardLine = (raw) => { // numbered moves, counted back from the final position when it is known
    let j; try { j = JSON.parse(raw || "null"); } catch (e) {} if (!j || !Array.isArray(j.moves) || !j.moves.length) return null;
    const f = String(j.fen || "").split(" "), turn = f[1] === "b" ? "b" : "w", full = +f[5] || 0, L = j.moves.length, other = (c) => (c === "w" ? "b" : "w");
    const first = full ? (L % 2 === 0 ? turn : other(turn)) : "w", blacks = first === "w" ? Math.floor(L / 2) : Math.ceil(L / 2);
    let n = full ? Math.max(1, full - blacks) : 1, out = "";
    j.moves.forEach((m, k) => { const c = k % 2 === 0 ? first : other(first); if (c === "w") out += n + ". "; else if (k === 0) out += n + "... "; out += m + " "; if (c === "b") n++; });
    return { note: j.note || "", text: out.trim() };
  };
  let stuGames = null; // the open student's games, for Replay
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rp]"); if (!b || !stuGames || !window.rfReplay) return;
    const k = b.dataset.rp;
    if (k[0] === "l") { const l = stuGames.lessons[+k.slice(1)]; if (l && l.board) window.rfReplay(l.board, "From the board in class"); return; }
    const g = k[0] === "m" ? stuGames.memberGames[+k.slice(1)] : stuGames.botGames[+k.slice(1)]; if (!g) return;
    window.rfReplay({ moves: g.moves.split(" ") }, k[0] === "m" ? `${g.white} vs ${g.black}` : `${stuGames.student.name} vs the ${g.bot} bot`, g.color === "b");
  });
  async function openStudent(id) {
    const dlg = byId("stuDialog"); byId("stuBody").innerHTML = "Loading..."; byId("stuName").textContent = "Student";
    if (!dlg.open) dlg.showModal();
    let d; try { d = await call("/api/admin/student?id=" + id); } catch (e) { byId("stuBody").textContent = e.message; return; }
    const u = d.student, day = (x) => (x ? shortDay(String(x).slice(0, 10)) : "");
    byId("stuName").textContent = u.name; stuGames = d;
    const today = todayCT(), nextL = d.lessons.filter((l) => l.date >= today && !["canceled", "declined", "done"].includes(l.status)).sort((x, y) => (x.date + x.time < y.date + y.time ? -1 : 1))[0];
    const facts = [nextL ? "Next lesson " + day(nextL.date) + " " + esc(nextL.time) + " CT" : "", u.age ? "Age " + u.age : "", u.member ? `${esc(u.plan)} member through ${esc(u.plan_until)}` : "No membership", "Joined " + day(u.created_at)].filter(Boolean).join(" | ");
    const stat = (n, t) => `<div class="stu-stat"><b>${n}</b><span>${t}</span></div>`;
    const done = d.lessons.filter((l) => l.status === "done").length;
    byId("stuBody").innerHTML = `<p class="print-only">Royal Fork Chess Coaching, progress report, ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p><p class="muted">${esc(u.email)}<br>${facts}</p>
      <p class="stu-actions"><button class="btn btn-gold btn-sm" type="button" id="stuHw">Give homework</button> <button class="btn btn-ghost btn-sm" type="button" id="stuPrint" title="Print it or save it as a PDF for the family">Print report</button></p>
      <div class="stu-stats">${stat(done, "Lessons done")}${stat(u.puzzle_rating || 800, "Puzzle rating")}${stat(u.puzzles_solved || 0, "Puzzles solved")}${stat(u.pvp_rating || 800, "Game rating")}${stat(`${d.games.wins}/${d.games.played}`, "Member games won")}${stat(d.tests[0] ? esc(d.tests[0].level) : "-", "Last assessment")}</div>
      <h3>Coach notes <small class="muted">(only coaches see these)</small></h3>
      <textarea class="stu-notes" id="stuNotes" maxlength="4000" rows="4" placeholder="Strengths, habits to fix, openings they play, anything to remember for the next lesson">${esc(u.coach_notes || "")}</textarea>
      <p class="stu-actions"><button class="btn btn-ghost btn-sm" type="button" id="stuNotesSave" data-id="${u.id}">Save notes</button> <span class="muted" id="stuNotesMsg"></span></p>
      <h3>Lessons and practice plans</h3>
      ${d.lessons.length ? d.lessons.map((l, li) => `<div class="stu-lesson"><div><b>${day(l.date)}</b> <small>${esc(l.time)} CT, ${l.len} min ${esc(l.mode)}, ${esc(l.status)}${l.teacher ? ", " + esc(l.teacher) : ""}${l.student_name && l.student_name !== u.name ? ", for " + esc(l.student_name) : ""}</small></div>${l.notes ? `<p class="stu-note">Family: ${esc(l.notes)}</p>` : ""}${l.plan ? `<p class="stu-plan">${esc(l.plan)}</p>` : ""}${boardLine(l.board) ? `<p class="stu-note">Board: ${esc(boardLine(l.board).text)}${/"start":"[^"]/.test(l.board) ? ` <button class="link-btn" type="button" data-rp="l${li}">Replay</button>` : ""}</p>` : ""}</div>`).join("") : '<p class="muted">No lessons yet.</p>'}
      <h3>Homework</h3>
      ${d.homework.length ? '<ul class="stu-list">' + d.homework.map((a) => `<li>${esc(a.title || "Homework")} <small>${day(a.created_at)}</small> <b>${a.score || 0} / ${a.total}</b>${a.done_at ? "" : " <small>(not finished" + (a.due ? ", due " + esc(a.due) : "") + ")</small>"}</li>`).join("") + "</ul>" : '<p class="muted">No homework yet.</p>'}
      ${d.quizzes.length ? "<h3>Class quizzes</h3><ul class=\"stu-list\">" + d.quizzes.map((q) => `<li>${esc(q.title || "Quiz")} <small>${day(q.at)}</small> <b>${q.score} / ${q.total}</b></li>`).join("") + "</ul>" : ""}
      ${(d.memberGames || []).length ? "<h3>Recent member games</h3><ul class=\"stu-list\">" + d.memberGames.map((g, i) => `<li>${esc(g.white)} vs ${esc(g.black)} <small>${day(g.at)}, ${esc(g.tc || "")}</small> <b>${g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === (g.color === "w") ? "won" : "lost"}</b> <button class="link-btn" type="button" data-rp="m${i}">Replay</button></li>`).join("") + "</ul>" : ""}
      ${(d.botGames || []).length ? "<h3>Recent bot games</h3><ul class=\"stu-list\">" + d.botGames.map((g, i) => `<li>${esc(g.bot)} bot, ${g.color === "w" ? "as White" : "as Black"} <small>${day(g.ended_at)}, ${g.length} moves</small> <b>${esc(g.result)}</b> <button class="link-btn" type="button" data-rp="b${i}">Replay</button></li>`).join("") + "</ul>" : ""}
      ${d.tests.length > 1 ? "<h3>Assessments</h3><ul class=\"stu-list\">" + d.tests.map((t) => `<li>${esc(t.month)} <b>${esc(t.level)}</b></li>`).join("") + "</ul>" : ""}`;
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-go-hw]")) byId("secHw").scrollIntoView({ behavior: "smooth" }); });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-student]"); if (b && !b.closest("#userTable")) openStudent(+b.dataset.student); });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#stuHw")) return;
    const em = byId("stuBody").querySelector("p.muted").firstChild.textContent.trim(), fm = byId("hwForm");
    byId("stuDialog").close(); fm.elements.email.value = em; fm.scrollIntoView({ behavior: "smooth", block: "center" }); fm.elements.title.focus();
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("#stuNotesSave"); if (!b) return;
    b.disabled = true; byId("stuNotesMsg").textContent = "Saving...";
    try { await call("/api/admin/student-notes", { id: +b.dataset.id, notes: byId("stuNotes").value }); byId("stuNotesMsg").textContent = "Saved."; }
    catch (err) { byId("stuNotesMsg").textContent = err.message; }
    b.disabled = false;
  });
  document.addEventListener("click", (e) => { if (e.target.closest("#stuPrint")) { document.body.classList.add("printing-student"); window.print(); } });
  window.addEventListener("afterprint", () => document.body.classList.remove("printing-student"));
  byId("stuClose").onclick = () => byId("stuDialog").close();
  byId("stuDialog").addEventListener("click", (e) => { if (e.target === byId("stuDialog")) byId("stuDialog").close(); });

  const form = (id, path, map) => byId(id).addEventListener("submit", async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    try { const r = await call(path, map ? map(f) : f); say(r.canceled !== undefined ? `Day off saved. ${r.canceled} lesson(s) canceled.` : r.planned === false ? "Date suggested. The other coach has to agree before Master members are told." : r.members !== undefined ? `Announced to ${r.members} Master member(s)${r.sent ? `, ${r.sent} emailed` : ""}.` : "Saved."); e.target.reset(); load(); } catch (x) { say(x.message); }
  });
  form("blockForm", "/api/admin/block", (f) => ({ ...f, on: true }));
  form("mcForm", "/api/admin/masterclass");
  form("planForm", "/api/admin/plan");
  form("creditForm", "/api/admin/credit");
  form("courseForm", "/api/admin/course");
  byId("keyForm").addEventListener("submit", (e) => { e.preventDefault(); KEY = byId("keyIn").value.trim(); byId("keyErr").textContent = ""; load(); });
  // on phones the tables become cards: give each cell its column name so the card still reads well
  const labelCells = (t) => { const hs = [...t.querySelectorAll("th")].map((h) => h.textContent.trim()); t.querySelectorAll("tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (td.tagName === "TD" && hs[i] && td.colSpan === 1) td.dataset.label = hs[i]; })); };
  // long tables (students, homework, quizzes) show 12 rows with Show all, and the students table has a search box
  const LONG = { userTable: "Search students by name or email", hwTable: "Search homework by student or title", qzTable: "" }, shown = {};
  const tidy = (t) => {
    if (!(t.id in LONG)) return;
    const rows = [...t.querySelectorAll("tr")].filter((tr) => tr.querySelector("td")), wrap = t.closest(".table-wrap");
    let box = wrap.previousElementSibling && wrap.previousElementSibling.classList.contains("table-tools") ? wrap.previousElementSibling : null;
    if (!box) { box = document.createElement("div"); box.className = "table-tools"; wrap.before(box); box.innerHTML = (LONG[t.id] ? `<input type="search" class="table-search" placeholder="${LONG[t.id]}" aria-label="${LONG[t.id]}">` : ""); const q = box.querySelector("input"); if (q) q.oninput = () => tidy(t); }
    let more = wrap.nextElementSibling && wrap.nextElementSibling.classList.contains("table-more") ? wrap.nextElementSibling : null;
    if (!more) { more = document.createElement("button"); more.type = "button"; more.className = "btn btn-ghost btn-sm table-more"; wrap.after(more); more.onclick = () => { shown[t.id] = !shown[t.id]; tidy(t); }; }
    const q = (box.querySelector("input") || {}).value || "", words = q.toLowerCase().trim();
    const hit = rows.filter((tr) => !words || tr.textContent.toLowerCase().includes(words));
    rows.forEach((tr) => (tr.hidden = !hit.includes(tr)));
    if (!words && !shown[t.id]) hit.slice(12).forEach((tr) => (tr.hidden = true));
    more.hidden = !!words || hit.length <= 12; more.textContent = shown[t.id] ? "Show fewer" : `Show all ${hit.length}`;
    box.hidden = rows.length <= 12 && !words;
  };
  // the jump menu: one button per section that is showing
  const buildNav = () => {
    const secs = [...document.querySelectorAll("#adminBody [data-nav]")].filter((x) => !x.hidden && x.offsetParent !== null);
    byId("coachNav").innerHTML = secs.map((x) => `<a href="#${x.id}">${x.dataset.nav}</a>`).join("");
  };
  new MutationObserver(() => requestAnimationFrame(buildNav)).observe(byId("adminBody"), { attributes: true, attributeFilter: ["hidden"], subtree: true });
  setTimeout(buildNav, 0);
  document.querySelectorAll(".admin-table").forEach((t) => { labelCells(t); tidy(t); new MutationObserver(() => { labelCells(t); tidy(t); }).observe(t, { childList: true, subtree: false }); });
  load(!KEY); // a teacher account opens it straight away; otherwise it asks how to sign in
  // look for new requests every minute while the page is open, unless the coach is in the middle of typing or reading something
  setInterval(() => {
    if (document.hidden || byId("adminBody").hidden) return;
    const a = document.activeElement;
    if (a && a.matches && a.matches("input, textarea, select")) return;
    if (document.querySelector("dialog[open]") || document.querySelector("#bkTable textarea, .plan-box textarea")) return;
    load(true);
  }, 60000);
})();
