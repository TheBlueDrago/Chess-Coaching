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
    const price = PRICES[st.mode][st.len], P = st.data && st.data.plan, day = st.data && st.data.days.find((d) => d.date === st.day);
    let note = "", priceText = money(price);
    const used = P && day && st.data.usage ? st.data.usage[day.week] : null;
    const inPlan = P && used && used.total < P.total && (st.len === 30 || used.long < P.max60) && (st.mode === "online" || (st.len === 30 && used.offline < P.offline));
    if (inPlan) {
      priceText = "Included";
      const left = P.total - used.total;
      note = `Included in your ${esc(P.name)} membership. You have ${left} membership class${left === 1 ? "" : "es"} left that weekend.`;
      if (P.max60 > 1) note += " One of your 30 minute classes can be a 1 hour class, and one 30 minute class can be in person.";
    } else if (u && st.mode === "online" && u[`makeup${st.len}`] > 0) { priceText = "Free"; note = "You have a make-up class, so this one is free."; }
    else {
      if (P && used) note = st.mode === "offline" && st.len === 60 ? "In-person membership classes are 30 minutes. " : `This would be outside your membership for that weekend. `;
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
    const btn = byId("bookBtn"), err = byId("bookErr"); err.textContent = ""; btn.disabled = true; btn.textContent = "Sending...";
    try {
      const r = await api("/api/book", { len: st.len, mode: st.mode, date: st.day, time: st.time, notes: byId("notes").value });
      const msg = r.kind === "member" ? "Request sent! This is one of your membership classes. The coach will accept it soon." : r.kind === "makeup" ? "Request sent! You used a make-up class. The coach will accept it soon." : `Request sent! When the coach accepts, pay ${money(r.price)} on your account page at least 24 hours before the lesson, or it is canceled.`;
      flash(`${msg} See it on <a href="account.html">your account</a>.`, "good");
      st.time = null; byId("notes").value = ""; await load(); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { err.textContent = e.message; summary(); if (e.status === 400) load(); }
  };
  seg("lenSeg", "len", "len"); seg("modeSeg", "mode", "mode");
  meReady.then(() => load());
})();
