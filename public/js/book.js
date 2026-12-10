// Booking page: pick length, online or in person, a weekend day and a free time.
(function () {
  const qs = new URLSearchParams(location.search);
  const st = { teacher: +qs.get("coach") || 0, coaches: [], len: 30, mode: qs.get("mode") === "offline" ? "offline" : "online", day: null, time: null, data: null };
  const PRICES = { online: { 30: 1500, 60: 2500 }, offline: { 30: 2500, 60: 4500 } };
  if (qs.get("canceled")) flash("Payment was canceled, so the lesson was not booked. Pick a time to try again.", "bad");
  const fmtDay = (d) => { const x = new Date(d + "T12:00:00Z"); return { wd: x.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), n: x.getUTCDate(), mo: x.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), long: x.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) }; };
  const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

  const WD = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
  function dayNote() {
    const t = st.data && st.data.teacher, d = t ? t.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => WD[x]) : ["Saturdays", "Sundays"];
    const list = d.length > 1 ? d.slice(0, -1).join(", ") + " and " + d[d.length - 1] : d[0];
    return `${t ? t.name.split(" ")[0] + " teaches" : "Lessons are"} one class a day, on ${list}. If a day is booked, pick another open day.`;
  }
  function drawCoaches() {
    const box = byId("coachPick"), list = st.coaches;
    if (!list.length) { box.hidden = true; return; }
    if (list.length === 1) st.teacher = list[0].id;
    box.innerHTML = `<p class="coach-q">${list.length === 1 ? "Your coach" : "Choose your coach"}</p><div class="coach-cards">` + list.map((t) => `<button type="button" role="radio" aria-checked="${t.id === st.teacher}" class="coach-card${t.id === st.teacher ? " on" : ""}" data-c="${t.id}"><b>${esc(t.name)}</b><small>${t.title ? esc(t.title) + " &middot; " : ""}${t.age ? "Age " + t.age : "Coach"}</small></button>`).join("") + `</div><a class="coach-more" href="coaches.html">Meet the coaches</a>`;
    box.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { st.teacher = +b.dataset.c; st.day = null; st.time = null; drawCoaches(); load(); }));
  }
  function seg(id, key, attr) {
    byId(id).querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", String(st[key]) === b.dataset[attr]);
      b.onclick = () => { st[key] = key === "len" ? +b.dataset[attr] : b.dataset[attr]; st.time = null; seg(id, key, attr); if (key === "len") load(); else summary(); };
    });
  }
  async function load() {
    byId("times").innerHTML = `<p class="muted">Loading times...</p>`;
    if (!st.teacher && st.coaches.length !== 1) { byId("days").innerHTML = `<div class="pick-first">Choose your coach above to see their open days and times.</div>`; byId("times").innerHTML = ""; summary(); return; }
    try { st.data = await api("/api/slots?len=" + st.len + "&teacher=" + (st.teacher || "")); } catch (e) { byId("times").innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    if (!st.day || !st.data.days.some((d) => d.date === st.day && d.times.length)) st.day = (st.data.days.find((d) => d.times.length) || { date: null }).date;
    drawDays(); drawTimes(); summary();
  }
  // month calendar: weekends you can book, weekdays greyed out
  function drawDays() {
    const days = st.data.days, byDate = Object.fromEntries(days.map((d) => [d.date, d]));
    const months = [...new Set(days.map((d) => d.date.slice(0, 7)))];
    if (!st.month || !months.includes(st.month)) st.month = (st.day || days[0].date).slice(0, 7);
    const mi = months.indexOf(st.month), [y, m] = st.month.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)), count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    let cells = "";
    for (let i = 0; i < first.getUTCDay(); i++) cells += `<span class="cal-cell blank"></span>`;
    for (let n = 1; n <= count; n++) {
      const date = `${st.month}-${String(n).padStart(2, "0")}`, d = byDate[date];
      if (!d) { cells += `<span class="cal-cell off" aria-hidden="true">${n}</span>`; continue; }
      const open = !d.closed && d.times.length > 0;
      cells += open ? `<button class="cal-cell day${date === st.day ? " on" : ""}" data-d="${date}" aria-label="${fmtDay(date).long}"><b>${n}</b></button>`
        : `<button class="cal-cell day closed" disabled aria-label="${fmtDay(date).long}: not available"><b>${n}</b></button>`;
    }
    byId("days").innerHTML = `<div class="cal-head"><button class="cal-nav" id="calPrev" aria-label="Previous month"${mi <= 0 ? " disabled" : ""}>&lsaquo;</button><b>${title}</b><button class="cal-nav" id="calNext" aria-label="Next month"${mi >= months.length - 1 ? " disabled" : ""}>&rsaquo;</button></div>
      <div class="cal-grid">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w, i) => `<span class="cal-wd${i === 0 || i === 6 ? " we" : ""}">${w}</span>`).join("")}${cells}</div>
      <p class="cal-key"><i class="k-free"></i>Open <i class="k-full"></i>Booked <i class="k-off"></i>No lessons</p><p class="cal-note">${esc(dayNote())}</p>`;
    byId("calPrev").onclick = () => { st.month = months[mi - 1]; drawDays(); };
    byId("calNext").onclick = () => { st.month = months[mi + 1]; drawDays(); };
    byId("days").querySelectorAll("[data-d]").forEach((el) => (el.onclick = () => { st.day = el.dataset.d; st.time = null; drawDays(); drawTimes(); summary(); }));
  }
  // Show the student's own clock when they are not on Central Time
  const myZone = Intl.DateTimeFormat().resolvedOptions().timeZone, chicago = ["America/Chicago", "America/Winnipeg", "America/Menominee", "America/Indiana/Knox", "America/Indiana/Tell_City", "America/North_Dakota/Center", "America/North_Dakota/New_Salem", "America/North_Dakota/Beulah", "CST6CDT"].includes(myZone);
  function localOf(date, t) {
    const [y, mo, d] = date.split("-").map(Number), [h, mi] = t.split(":").map(Number), guess = Date.UTC(y, mo - 1, d, h, mi);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    const at = new Date(guess + (guess - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute)));
    return at.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
  }
  function drawTimes() {
    const d = st.data.days.find((x) => x.date === st.day), T = byId("times");
    if (!d) return (T.innerHTML = `<p class="muted">Every day on the calendar is booked right now. Please check back soon.</p>`);
    if (d.closed) return (T.innerHTML = `<p class="note bad">No lessons this day${d.reason ? ": " + esc(d.reason) : ""}. Sorry! Please pick another day.</p>`);
    if (!d.times.length) return (T.innerHTML = `<p class="muted">This day is booked. Please pick another day.</p>`);
    T.innerHTML = d.times.map((t) => `<button class="time${t === st.time ? " on" : ""}" data-t="${t}">${fmtTime(t)}</button>`).join("");
    if (!chicago && myZone) T.insertAdjacentHTML("beforeend", `<p class="muted tz-note">Times are Central Time (CT).${st.time ? ` ${fmtTime(st.time)} CT is <b>${localOf(st.day, st.time)}</b> where you are.` : " Pick a time to see it in your own time zone."}</p>`);
    T.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { st.time = b.dataset.t; drawTimes(); summary(); }));
  }
  function summary() {
    const u = ME && ME.user, coach = st.coaches.find((t) => t.id === st.teacher);
    byId("sCoach").textContent = coach ? coach.name + (coach.title ? ", " + coach.title : "") : "Choose a coach";
    byId("sLen").textContent = st.len === 60 ? "1 hour" : "30 minutes";
    byId("sMode").textContent = st.mode === "offline" ? "In person" : "Online";
    byId("sWhen").textContent = st.time ? `${fmtDay(st.day).long}, ${fmtTime(st.time)} CT` : "Pick a time";
    const price = PRICES[st.mode][st.len], P = st.data && st.data.plan, day = st.data && st.data.days && st.data.days.find((d) => d.date === st.day);
    let note = "", priceText = money(price);
    const used = P && day && st.data.usage ? st.data.usage[day.month] : null;
    const inPlan = P && used && used.total < P.total && (st.len === 30 || used.long < P.max60) && (st.mode === "online" || (st.len === 30 && used.offline < P.offline));
    if (inPlan) {
      priceText = "Included";
      const left = P.total - used.total;
      note = `Included in your ${esc(P.name)} membership. You have ${left} membership class${left === 1 ? "" : "es"} left that month.`;
      if (P.max60 > 1) note += " One of your 30 minute classes can be a 1 hour class, and one 30 minute class can be in person.";
    } else if (u && st.mode === "online" && u[`makeup${st.len}`] > 0) { priceText = "Free"; note = "You have a make-up class, so this one is free."; }
    else {
      if (P && used) note = st.mode === "offline" && st.len === 60 ? "In-person membership classes are 30 minutes. " : `Your membership classes for that month are used up. `;
      note += `After the coach accepts, pay ${money(price)} on your account page at least 24 hours before the lesson, or it is canceled.`;
    }
    byId("sPrice").textContent = priceText;
    if (st.mode === "offline") note += (note ? " " : "") + (SITE.whatsapp ? `The place for in-person lessons is shared in the <a href="${SITE.whatsapp}" target="_blank" rel="noopener">WhatsApp group</a>, never on this website. Join it and tell the coach.` : "The place for in-person lessons is shared in the coach's WhatsApp group, never on this website.");
    byId("sNote").innerHTML = note;
    const btn = byId("bookBtn");
    if (!u) { btn.disabled = false; btn.textContent = "Log in to book"; }
    else { btn.disabled = !st.time; btn.textContent = st.time ? "Send booking request" : "Pick a time"; }
  }
  byId("bookBtn").onclick = async () => {
    if (!ME.user) return (location.href = "signup.html?next=" + encodeURIComponent("book.html" + location.search));
    const btn = byId("bookBtn"), err = byId("bookErr"); err.textContent = "";
    if (st.coaches.length && !st.teacher) { err.textContent = "Please choose your coach."; byId("coachPick").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    const who = { studentName: byId("sName").value.trim(), studentAge: +byId("sAge").value, parentName: byId("pName").value.trim(), parentPhone: byId("pPhone").value.trim() };
    if (!who.studentName) { err.textContent = "Please enter the student's name."; byId("sName").focus(); return; }
    if (!who.studentAge) { err.textContent = "Please enter the student's age."; byId("sAge").focus(); return; }
    if (who.studentAge < 6) { err.textContent = "Lessons are for students 6 years old and up."; byId("sAge").focus(); return; }
    if (!who.parentName) { err.textContent = "Please enter a parent's name."; byId("pName").focus(); return; }
    if (who.parentPhone.replace(/\D/g, "").length < 7) { err.textContent = "Please enter a parent's phone number."; byId("pPhone").focus(); return; }
    try { localStorage.setItem("rf-who", JSON.stringify({ ...who, studentAge: who.studentAge })); } catch (e) {}
    if (!byId("level").value) { err.textContent = "Please choose your level, like Intermediate 2."; byId("level").focus(); return; }
    btn.disabled = true; btn.textContent = "Sending...";
    try {
      const r = await api("/api/book", { len: st.len, mode: st.mode, date: st.day, time: st.time, notes: byId("notes").value, level: byId("level").value, teacher: st.teacher || 0, ...who });
      const msg = r.kind === "member" ? "Request sent! This is one of your membership classes. The coach will accept it soon." : r.kind === "makeup" ? "Request sent! You used a make-up class. The coach will accept it soon." : `Request sent! When the coach accepts, pay ${money(r.price)} on your account page at least 24 hours before the lesson, or it is canceled.`;
      flash(`${msg} See it on <a href="account.html">your account</a>.`, "good");
      st.time = null; byId("notes").value = ""; await load(); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { err.textContent = e.message; summary(); if (e.status === 400) load(); }
  };
  seg("lenSeg", "len", "len"); seg("modeSeg", "mode", "mode");
  meReady.then(async () => {
    // fill in the student and parent from last time (or the account's name and age)
    let saved = {}; try { saved = JSON.parse(localStorage.getItem("rf-who") || "{}"); } catch (e) {}
    const u = ME && ME.user;
    if (u && !saved.parentName) { // a new device: use the details from the last booking
      try { const last = ((await api("/api/bookings")).bookings || []).filter((x) => x.parent_name).pop(); if (last) saved = { studentName: last.student_name, studentAge: last.student_age, parentName: last.parent_name, parentPhone: last.parent_phone }; } catch (e) {}
    }
    byId("sName").value = saved.studentName || (u && u.name) || "";
    byId("sAge").value = saved.studentAge || (u && u.age) || "";
    byId("pName").value = saved.parentName || ""; byId("pPhone").value = saved.parentPhone || "";
    try { st.coaches = (await (await fetch("/api/teachers", { credentials: "same-origin" })).json()).teachers || []; } catch (e) { st.coaches = []; }
    if (!st.teacher && u && st.coaches.length > 1) { // the coach from their last lesson
      try { const prev = ((await api("/api/bookings")).bookings || []).filter((x) => x.teacher_id && x.status !== "canceled").pop(); if (prev && st.coaches.some((t) => t.id === prev.teacher_id)) st.teacher = prev.teacher_id; } catch (e) {}
    }
    if (st.teacher && !st.coaches.some((t) => t.id === st.teacher)) st.teacher = 0;
    drawCoaches(); load();
  });
})();

// your level: filled in from your assessment, and you can change it
fetch("/api/assessment", { credentials: "same-origin" }).then((r) => r.json()).then((j) => {
  const lv = j && (j.level || j.last), sel = byId("level");
  if (lv && sel && !sel.value) { sel.value = lv; byId("levelHelp").textContent = "From your assessment. You can change it."; }
}).catch(() => {});

