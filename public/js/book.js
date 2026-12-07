// Booking page: pick length, online or in person, a weekend day and a free time.
(function () {
  const qs = new URLSearchParams(location.search);
  const st = { len: 30, mode: qs.get("mode") === "offline" ? "offline" : "online", day: null, time: null, data: null };
  const PRICES = { online: { 30: 1500, 60: 2500 }, offline: { 30: 2500, 60: 4500 } };
  if (qs.get("canceled")) flash("Payment was canceled, so the lesson was not booked. Pick a time to try again.", "bad");
  const fmtDay = (d) => { const x = new Date(d + "T12:00:00Z"); return { wd: x.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), n: x.getUTCDate(), mo: x.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), long: x.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) }; };
  const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

  function seg(id, key, attr) {
    byId(id).querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", String(st[key]) === b.dataset[attr]);
      b.onclick = () => { st[key] = key === "len" ? +b.dataset[attr] : b.dataset[attr]; st.time = null; seg(id, key, attr); if (key === "len") load(); else summary(); };
    });
  }
  async function load() {
    byId("times").innerHTML = `<p class="muted">Loading free times...</p>`;
    try { st.data = await api("/api/slots?len=" + st.len); } catch (e) { byId("times").innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    if (!st.day || !st.data.days.some((d) => d.date === st.day && d.times.length)) st.day = (st.data.days.find((d) => d.times.length) || st.data.days[0]).date;
    drawDays(); drawTimes(); summary();
  }
  function drawDays() {
    byId("days").innerHTML = st.data.days.map((d) => { const f = fmtDay(d.date);
      return `<button class="day${d.date === st.day ? " on" : ""}${d.closed || !d.times.length ? " closed" : ""}" data-d="${d.date}"><small>${f.wd}</small><b>${f.n}</b><small>${d.closed ? "Canceled" : d.times.length ? d.times.length + " free" : "None free"}</small></button>`; }).join("");
    byId("days").querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { st.day = b.dataset.d; st.time = null; drawDays(); drawTimes(); summary(); }));
  }
  function drawTimes() {
    const d = st.data.days.find((x) => x.date === st.day), T = byId("times");
    if (d.closed) return (T.innerHTML = `<p class="note bad">No lessons this day${d.reason ? ": " + esc(d.reason) : ""}. Sorry! Please pick another day.</p>`);
    if (!d.times.length) return (T.innerHTML = `<p class="muted">No free ${st.len === 60 ? "1 hour" : "30 minute"} times left this day. Try another day${st.len === 60 ? " or a 30 minute lesson" : ""}.</p>`);
    T.innerHTML = d.times.map((t) => `<button class="time${t === st.time ? " on" : ""}" data-t="${t}">${fmtTime(t)}</button>`).join("");
    T.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { st.time = b.dataset.t; drawTimes(); summary(); }));
  }
  function summary() {
    const u = ME && ME.user;
    byId("sLen").textContent = st.len === 60 ? "1 hour" : "30 minutes";
    byId("sMode").textContent = st.mode === "offline" ? "In person" : "Online";
    byId("sWhen").textContent = st.time ? `${fmtDay(st.day).long}, ${fmtTime(st.time)} CT` : "Pick a time";
    const price = PRICES[st.mode][st.len], member = u && u.plan !== "none";
    let note = "", priceText = money(price);
    const inPlan = member && (u.plan === "master" ? (st.mode === "online" || st.len === 30) : (st.mode === "online" && st.len === 30));
    if (inPlan) { priceText = "Included"; note = `Included in your ${u.planName} membership while you still have this week's ${st.len === 60 ? "1 hour" : "30 minute"} class${st.mode === "offline" ? " (one 30 minute class a week can be in person)" : ""}. After that it is a ${money(price)} lesson.`; }
    else if (u && st.mode === "online" && u[`makeup${st.len}`] > 0) { priceText = "Free"; note = "You have a make-up class, so this one is free."; }
    byId("sPrice").textContent = priceText;
    if (st.mode === "offline") note += (note ? " " : "") + (SITE.whatsapp ? `In-person lessons are arranged in the WhatsApp group. <a href="${SITE.whatsapp}" target="_blank" rel="noopener">Join the group</a> and tell the coach where and when works for you.` : "In-person lessons are arranged in the coach's WhatsApp group. Join it and tell the coach where and when works for you.");
    byId("sNote").innerHTML = note;
    const btn = byId("bookBtn");
    if (!u) { btn.disabled = false; btn.textContent = "Log in to book"; }
    else { btn.disabled = !st.time; btn.textContent = st.time ? "Book this time" : "Pick a time"; }
  }
  byId("bookBtn").onclick = async () => {
    if (!ME.user) return (location.href = "signup.html?next=" + encodeURIComponent("book.html" + location.search));
    const btn = byId("bookBtn"), err = byId("bookErr"); err.textContent = ""; btn.disabled = true; btn.textContent = "Booking...";
    try {
      const r = await api("/api/book", { len: st.len, mode: st.mode, date: st.day, time: st.time, notes: byId("notes").value });
      if (r.pay) { btn.textContent = "Opening payment..."; location.href = (await api("/api/checkout", { kind: "lesson", item: r.id })).url; return; }
      const msg = r.kind === "member" ? "Booked! This is one of your membership classes." : r.kind === "makeup" ? "Booked! You used a make-up class." : `Request sent! The coach will confirm and tell you how to pay ${money(r.price)}.`;
      flash(`${msg} See it on <a href="account.html">your account</a>.`, "good");
      st.time = null; byId("notes").value = ""; await load(); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { err.textContent = e.message; summary(); if (e.status === 400) load(); }
  };
  seg("lenSeg", "len", "len"); seg("modeSeg", "mode", "mode");
  meReady.then(() => load());
})();
