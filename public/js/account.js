// Account page: membership, lessons, training links, log out.
  const boardLine = (raw) => { // numbered moves, counted back from the final position when it is known
    let j; try { j = JSON.parse(raw || "null"); } catch (e) {} if (!j || !Array.isArray(j.moves) || !j.moves.length) return null;
    const f = String(j.fen || "").split(" "), turn = f[1] === "b" ? "b" : "w", full = +f[5] || 0, L = j.moves.length, other = (c) => (c === "w" ? "b" : "w");
    const first = full ? (L % 2 === 0 ? turn : other(turn)) : "w", blacks = first === "w" ? Math.floor(L / 2) : Math.ceil(L / 2);
    let n = full ? Math.max(1, full - blacks) : 1, out = "";
    j.moves.forEach((m, k) => { const c = k % 2 === 0 ? first : other(first); if (c === "w") out += n + ". "; else if (k === 0) out += n + "... "; out += m + " "; if (c === "b") n++; });
    return { note: j.note || "", text: out.trim() };
  };
(async function () {
  // replay the moves from a class, one at a time
  let replayData = {};
  function openReplay(raw, title) {
    let j; try { j = JSON.parse(raw); } catch (e) { return; }
    let dlg = document.getElementById("replayDlg");
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.id = "replayDlg"; dlg.className = "stu-dialog replay-dlg";
      dlg.innerHTML = '<div class="stu-head"><h2 id="replayTitle"></h2><button class="btn btn-ghost btn-sm" type="button" id="replayClose">Close</button></div><div class="replay-board" id="replayBoard"></div><p class="replay-move" id="replayMove"></p><div class="replay-nav"><button class="btn btn-ghost btn-sm" type="button" id="rpFirst">Start</button><button class="btn btn-ghost btn-sm" type="button" id="rpBack">Back</button><button class="btn btn-gold btn-sm" type="button" id="rpFwd">Forward</button><button class="btn btn-ghost btn-sm" type="button" id="rpLast">End</button></div>';
      document.body.appendChild(dlg);
      dlg.querySelector("#replayClose").onclick = () => dlg.close();
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } if (e.key === "ArrowRight") { e.preventDefault(); go(1); } });
      replayData.board = Board(dlg.querySelector("#replayBoard"), { side: () => "x", onMove: () => {} });
      dlg.querySelector("#rpFirst").onclick = () => go(-999); dlg.querySelector("#rpBack").onclick = () => go(-1);
      dlg.querySelector("#rpFwd").onclick = () => go(1); dlg.querySelector("#rpLast").onclick = () => go(999);
    }
    // every position along the line, from the start
    const states = [Chess.fromFEN(j.start)], lasts = [[]], names = [];
    for (const san of j.moves) { const s = states[states.length - 1], m = Chess.legal(s).find((x) => Chess.san(s, x) === san); if (!m) break; states.push(Chess.make(s, m)); lasts.push([m.from, m.to]); names.push(san); }
    replayData = { ...replayData, states, lasts, names, i: 0, flip: false };
    dlg.querySelector("#replayTitle").textContent = title || "From the board in class";
    go(-999); dlg.showModal(); dlg.querySelector("#rpFwd").focus();
  }
  function go(d) {
    const r = replayData; r.i = Math.max(0, Math.min(r.states.length - 1, r.i + d));
    r.board.set(r.states[r.i], { last: r.lasts[r.i] }); r.board.lock(true);
    const s0 = r.states[0], n0 = s0.full || 1, k = r.i - 1, ply = (s0.turn === "b" ? 1 : 0) + k;
    document.getElementById("replayMove").textContent = r.i === 0 ? "The starting position. Press Forward or the Right arrow." : `${n0 + Math.floor(ply / 2)}${ply % 2 ? "..." : "."} ${r.names[k]}   (move ${r.i} of ${r.states.length - 1})`;
  }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-replay]"); if (b && replayData.src) { const x = replayData.src[b.dataset.replay]; if (x) openReplay(x.board, x.title); } });

  const me = await meReady;
  if (!me.user) return (location.href = "login.html?next=" + encodeURIComponent("account.html" + location.search));
  const u = me.user, qs = new URLSearchParams(location.search);
  byId("hello").textContent = "Hi, " + u.name.split(" ")[0];
  byId("helloSub").textContent = u.plan !== "none" ? `${u.planName} member` : "Welcome to Royal Fork Chess Coaching.";
  byId("acctEmail").textContent = u.email;
  const paid = qs.get("paid");
  if (paid === "plan") flash("Thank you! Your membership is being switched on. If it does not show yet, refresh in a few seconds.", "good");
  if (paid === "lesson") flash("Thank you! Your lesson is paid. See you there.", "good");

  /* membership */
  const PLANS = [
    { id: "starter", name: "Starter", price: "$40", feat: false, items: ["3 classes a month: 30 min online", "Bots and live games with other members", "25 puzzles a day", "Half price courses"] },
    { id: "master", name: "Master", price: "$70", feat: true, items: ["3 classes a month: one 1 hour + two 30 min", "Turn a 30 min class into 1 hour, or make one in person", "A free master class when the coach holds one", "Bots, live games with other members, unlimited puzzles, all courses"] },
  ];
  const pb = byId("planBody");
  if (u.plan !== "none") {
    const credits = [u.makeup30 && `${u.makeup30} make-up 30 min`, u.makeup60 && `${u.makeup60} make-up 1 hour`].filter(Boolean).join(", ");
    pb.innerHTML = `<div class="plan-now"><div><b>${esc(u.planName)}</b><p class="muted" style="margin:4px 0 0">${u.renews ? "Renews monthly. " : ""}Active through ${esc(u.planUntil)}.</p></div>
      ${u.renews ? `<button class="btn btn-ghost btn-sm" id="portalBtn">Manage billing</button>` : ""}</div>
      <p style="margin-top:14px">${u.plan === "master" ? "Each month: 3 classes, one 1 hour and two 30 minutes. You can turn one 30 minute class into 1 hour, and one 30 minute class can be in person." : "Each month: 3 classes of 30 minutes, online."} Book them on the booking page. Classes you do not book that month do not carry over; classes the coach declines or cancels are made up.${credits ? ` <b>Make-up classes:</b> ${credits}.` : ""}</p>`;
    const pbtn = byId("portalBtn");
    if (pbtn) pbtn.onclick = async () => { try { location.href = (await api("/api/portal", {})).url; } catch (e) { flash(esc(e.message), "bad"); } };
  } else {
    pb.innerHTML = `<p>Join for monthly classes, bots and puzzles. Charged monthly, cancel any time. Some classes may be canceled; missed classes are made up.</p>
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
  let lastLevel = ""; try { const a = JSON.parse(localStorage.getItem("cc-assessment") || "null"); if (a && a.level) lastLevel = "Last: " + a.level; } catch (e) {}
  byId("quick").innerHTML = [
    ["puzzles.html", "Puzzles", me.puzzleLimit ? `${Math.max(0, me.puzzleLimit - me.puzzlesToday)} left today` : "Unlimited"],
    ["play.html", "Play the bots", member ? "5 bots" : "Pawn and Knight"],
    ["versus.html", "Play other members", member ? "Live games" : "Members"],
    ["courses.html", "Courses", u.plan === "master" ? "All included" : me.courses.length ? `${me.courses.length} owned` : u.plan === "starter" ? "Half price" : "Buy a course"],
    ["assessment.html", "Skill assessment", lastLevel || "Free"],
  ].map(([h, t, s]) => `<a href="${h}" class="${s === "Members" ? "lock" : ""}">${t}<small>${s}</small></a>`).join("");

  /* lessons */
  async function loadBookings() {
    const { bookings } = await api("/api/bookings");
    replayData.src = {}; for (const b of bookings) if (b.board) replayData.src[b.id] = { board: b.board, title: (b.board && (JSON.parse(b.board).note || "")) || "From the board in class" };
    const L = byId("bkList");
    if (!bookings.length) return (L.innerHTML = `<p class="muted">No lessons yet.</p>`);
    const fmt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
    const label = { requested: "Waiting for the coach", confirmed: "Accepted", paid: "Paid", canceled: "Canceled", done: "Done" };
    const fmtT = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
    const todayCT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    const isPast = (b) => ["done", "canceled"].includes(b.status) || b.date < todayCT;
    const card = (b) => {
      const t = new Date(`${b.date}T${b.time}:00`), [h, m] = b.time.split(":").map(Number);
      const time = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
      const what = `${b.student_name ? "For " + esc(b.student_name) + ". " : ""}${b.teacher ? "With " + esc(b.teacher) + (b.teacher_title ? " (" + esc(b.teacher_title) + ")" : "") + ". " : ""}${b.level ? esc(b.level) + ", " : ""}${b.len === 60 ? "1 hour" : "30 min"} ${b.mode === "offline" ? "in person" : "online"}${b.kind === "member" ? ", membership class" : b.kind === "makeup" ? ", make-up class" : ""}`;
      const canCancel = b.canCancel, late = !b.canCancel && ["requested", "confirmed", "paid"].includes(b.status) && !isPast(b); // online canceling closes 24 hours before
      let extra = "";
      if (b.kind === "single" && b.status === "requested") extra = `<small class="pay-due">After the coach accepts, pay by ${fmt(b.payBy.date)}, ${fmtT(b.payBy.time)} CT.</small>`;
      if (b.canPay) extra = `<small class="pay-due">Pay by ${fmt(b.payBy.date)}, ${fmtT(b.payBy.time)} CT or the lesson is canceled.</small><button class="btn btn-gold btn-sm" data-pay="${b.id}">Pay ${money(b.price_cents)}</button>`;
      if (b.joinable) extra += `<a class="btn btn-gold btn-sm" href="class.html?room=${b.room}">Join class now</a>`;
      else if (["confirmed", "paid"].includes(b.status)) extra += `<small class="muted">The Join class button shows here 15 minutes before the start. The class happens right on this website.</small>`;
      const ready = b.status === "paid" || (b.status === "confirmed" && b.kind !== "single");
      if (ready && b.date >= new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date())) extra += `<button class="link-btn" data-ics="${b.id}">Add to calendar</button>`;
      return `<div class="bk"><b>${fmt(b.date)}, ${time} CT</b><span class="tag ${b.status}">${label[b.status] || b.status}</span>
        <small>${what}${b.price_cents ? ", " + money(b.price_cents) : ""}${b.reason ? ". " + esc(b.reason) : ""}</small>${boardLine(b.board) ? `<div class="bk-plan"><b>From the board in class${boardLine(b.board).note ? ": " + esc(boardLine(b.board).note) : ""}</b><p>${esc(boardLine(b.board).text)}</p>${(() => { try { return JSON.parse(b.board).start ? `<button class="btn btn-ghost btn-sm" type="button" data-replay="${b.id}">Replay on a board</button>` : ""; } catch (e) { return ""; } })()}</div>` : ""}${b.plan ? `<div class="bk-plan"><b>Practice plan from the coach</b><p>${esc(b.plan)}</p></div>` : ""}${extra}${canCancel ? `<button class="link-btn" data-cancel="${b.id}">Cancel</button>` : late ? `<small class="muted">Less than 24 hours to go: to cancel, message the coach.</small>` : ""}</div>`;
    };
    const up = bookings.filter((b) => !isPast(b)), past = bookings.filter(isPast).reverse(); // upcoming soonest first, then past lessons newest first
    L.innerHTML = (up.length ? up.map(card).join("") : `<p class="muted">No upcoming lessons.</p>`) + (past.length ? `<h3 class="bk-past-h">Past lessons</h3>` + past.map(card).join("") : "");
    L.querySelectorAll("[data-ics]").forEach((btn) => (btn.onclick = () => {
      const b = bookings.find((x) => x.id === +btn.dataset.ics);
      // Central Time to UTC for that date (handles daylight saving)
      const [y, mo, d] = b.date.split("-").map(Number), [h, mi] = b.time.split(":").map(Number);
      const guess = Date.UTC(y, mo - 1, d, h, mi);
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
      const start = guess + (guess - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute)), end = start + b.len * 60000;
      const z = (t) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Royal Fork Chess Coaching//EN", "BEGIN:VEVENT", `UID:rf-${b.id}@royalefork`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(start)}`, `DTEND:${z(end)}`,
        `SUMMARY:Chess lesson (${b.len === 60 ? "1 hour" : "30 min"}${b.mode === "offline" ? ", in person" : ", online"})`, `DESCRIPTION:Royal Fork Chess Coaching. ${b.mode === "offline" ? "The place is in the WhatsApp chat." : "The coach shares how to join before the lesson."}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })); a.download = `chess-lesson-${b.date}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }));
    L.querySelectorAll("[data-pay]").forEach((btn) => (btn.onclick = async () => {
      btn.disabled = true;
      try { location.href = (await api("/api/checkout", { kind: "lesson", item: +btn.dataset.pay })).url; }
      catch (e) { flash(esc(e.message), "bad"); btn.disabled = false; }
    }));
    L.querySelectorAll("[data-cancel]").forEach((btn) => (btn.onclick = async () => {
      if (!confirm("Cancel this lesson?")) return;
      try { const r = await api("/api/bookings/cancel", { id: +btn.dataset.cancel }); flash(r.refunded ? "Canceled. Your refund is on its way." : r.credit ? "Canceled. You have a make-up class to book." : "Canceled.", "good"); loadBookings(); }
      catch (e) { flash(esc(e.message), "bad"); }
    }));
  }
  loadBookings().catch((e) => (byId("bkList").innerHTML = `<p class="muted">${esc(e.message)}</p>`));

  /* master classes (Master members) */
  async function loadMasters() {
    const box = byId("mcBox");
    if (!box || u.plan !== "master") return;
    box.hidden = false;
    const { classes } = await api("/api/masterclasses");
    const L = byId("mcList");
    if (!classes.length) return (L.innerHTML = `<p class="muted">No master class planned right now. The coach will email you when there is one.</p>`);
    const fmt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
    const fmtT = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
    L.innerHTML = classes.map((m) => `<div class="bk"><b>${esc(m.title)}</b><span class="tag ${m.status === "planned" ? (m.me ? "paid" : "requested") : "canceled"}">${m.status === "planned" ? (m.me ? "You're coming" : "Open") : m.status === "canceled" ? "Canceled" : "Done"}</span>
      <small>${fmt(m.date)}, ${fmtT(m.time)} CT, ${m.len} min. ${m.going} going.${m.details ? " " + esc(m.details) : ""}</small>
      ${m.joinable ? `<a class="btn btn-gold btn-sm" href="class.html?room=${m.room}">Join master class</a>` : ""}${m.status === "planned" ? `<button class="${m.me ? "link-btn" : "btn btn-gold btn-sm"}" data-rsvp="${m.id}" data-go="${m.me ? 0 : 1}">${m.me ? "I can't come" : "I'm coming"}</button>` : ""}</div>`).join("");
    L.querySelectorAll("[data-rsvp]").forEach((b) => (b.onclick = async () => {
      try { await api("/api/masterclasses/rsvp", { id: +b.dataset.rsvp, going: b.dataset.go === "1" }); loadMasters(); } catch (e) { flash(esc(e.message), "bad"); }
    }));
  }
  loadMasters().catch(() => {});

  /* progress, homework and class quiz scores */
  async function loadDash() {
    const ps = u.puzzles || {};
    let lvl = "Not taken yet", next = "";
    try { const as = await api("/api/assessment"); lvl = as.level || as.last || (as.state && !as.done ? "In progress" : "Not taken yet"); if (as.done) next = "Next one opens " + new Date(as.retakeOn + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }); } catch (e) {}
    byId("dashStats").innerHTML = [["Level", esc(lvl), next || '<a href="assessment.html">Take the assessment</a>'], ["Puzzle rating", ps.rating || 800, (ps.solved || 0) + " solved"], ["Best streak", ps.best || 0, "puzzles in a row"]]
      .map(([k, v, s]) => '<div><span>' + k + '</span><b>' + v + '</b><small>' + s + '</small></div>').join("");
    const hw = await api("/api/assignments");
    byId("hwList").innerHTML = hw.assignments.length ? hw.assignments.map((x) => '<div class="bk"><b>' + esc(x.title) + '</b><span class="tag ' + (x.done ? "paid" : "requested") + '">' + (x.done ? "Done: " + x.score + " of " + x.total : x.answered + " of " + x.total + " done") + '</span>' + (x.note ? '<small>' + esc(x.note) + '</small>' : "") + (x.done ? "" : '<a class="btn btn-gold btn-sm" href="homework.html?a=' + x.id + '">' + (x.answered ? "Keep going" : "Start") + '</a>') + '</div>').join("") : '<p class="muted">No homework right now. The coach can send you puzzles to practice.</p>';
    byId("qzList").innerHTML = hw.quizzes.length ? hw.quizzes.map((q) => '<div class="bk"><b>' + esc(q.title) + '</b><span class="tag paid">' + q.score + " of " + q.total + '</span><small>' + new Date(q.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) + '</small></div>').join("") : '<p class="muted">Quizzes from your online classes show up here.</p>';
  }
  loadDash().catch(() => {});

  // change the password (Google accounts can add one)
  if (!u.hasPassword) { byId("pwCurL").hidden = true; document.querySelector(".pw-acct summary").textContent = "Add a password"; }
  byId("pwForm2").addEventListener("submit", async (e) => {
    e.preventDefault(); const er = byId("pwErr"); er.textContent = ""; er.classList.remove("ok-msg");
    try { await api("/api/account/password", { current: byId("pwCur").value, next: byId("pwNew").value }); byId("pwCur").value = byId("pwNew").value = ""; er.textContent = "Saved. Other devices are signed out."; er.classList.add("ok-msg"); u.hasPassword = true; byId("pwCurL").hidden = false; }
    catch (x) { er.textContent = x.message; }
  });
  // delete the account (password, or type DELETE for Google accounts)
  if (!u.hasPassword) { byId("delPassL").hidden = true; byId("delTypeL").hidden = false; }
  byId("delForm").addEventListener("submit", async (e) => {
    e.preventDefault(); byId("delErr").textContent = "";
    if (!confirm("Delete this account and everything saved with it? This cannot be undone.")) return;
    try { await api("/api/account/delete", { password: byId("delPass").value, confirm: byId("delType").value }); alert("Your account and everything saved with it were deleted."); location.href = "index.html"; }
    catch (x) { byId("delErr").textContent = x.message; }
  });
  byId("logoutBtn").onclick = async () => { await api("/api/logout", {}).catch(() => {}); location.href = "index.html"; };
})();
