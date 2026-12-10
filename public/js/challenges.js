// Student dashboard challenges: puzzle of the day (free, solve it right here), beat-this-bot ladder,
// today's goals and a streak. Kept on this device (no server writes needed).
(async function () {
  const me = await meReady; if (!me.user) return;
  const u = me.user, member = u.plan !== "none", canPlay = member ? 5 : 2; // free accounts: Pawn and Knight bots
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() - 864e5));
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const daily = load("rf-daily", { last: "", streak: 0, best: 0, res: {} });
  const BOTS = [["Pawn", "Just learning"], ["Knight", "Friendly"], ["Bishop", "Solid"], ["Rook", "Tough"], ["Queen", "Toughest"]];
  const PIECE = { Pawn: "P", Knight: "N", Bishop: "B", Rook: "R", Queen: "Q" };
  let homeworkLeft = 0;

  function streak() {
    const s = daily.last === today || daily.last === yesterday ? daily.streak : 0;
    byId("streakChip").innerHTML = s ? `<b>${s}</b> day streak${daily.best > s ? ` <small>best ${daily.best}</small>` : ""}` : `Solve today's puzzle to start a streak`;
    byId("streakChip").classList.toggle("hot", s >= 3);
  }

  /* puzzle of the day */
  async function puzzle() {
    let d; try { d = await api("/api/daily"); } catch (e) { byId("dTask").textContent = e.message; return; }
    const done = daily.res[d.date];
    const side = d.puzzle.fen.split(" ")[1];
    const tm = /^(White|Black) to move(?:\. | and )(.*?)\.?$/.exec(String(d.puzzle.task)), who = tm ? tm[1] + " to move" : d.puzzle.task, goal = tm ? tm[2].charAt(0).toUpperCase() + tm[2].slice(1) : "";
    byId("dTask").innerHTML = `<span class="side-dot ${side}" aria-hidden="true"></span><span><b>${esc(who)}</b><small>${esc(goal || "")}</small></span>`;
    byId("dTask").classList.add(side === "w" ? "dp-w" : "dp-b");
    byId("dDate").textContent = new Date(d.date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    const lvl = (r) => r < 1000 ? "Easy" : r < 1300 ? "Medium" : "Hard";
    byId("dChips").innerHTML = `<span class="dp-chip">${lvl(d.puzzle.rating || 1200)}</span><span class="dp-chip">Rating ${d.puzzle.rating || 1200}</span><span class="dp-chip">${d.puzzle.mate ? "Checkmate" : "Tactic"}</span>`;
    // time until the next puzzle (midnight Central Time)
    const nextIn = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value])); const m = 24 * 60 - (+p.hour * 60 + +p.minute); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min"; };
    const ribbon = (ok) => { const r = byId("dResult"); r.hidden = false; r.className = "dp-result " + (ok ? "good" : "bad"); r.innerHTML = `<b>${ok ? "Solved" : "Missed"}</b><small>Next puzzle in ${nextIn()}</small>`; };
    const left = me.puzzleLimit === null || me.puzzleLimit === undefined ? null : Math.max(0, me.puzzleLimit - (me.puzzlesToday || 0));
    byId("dBoard").insertAdjacentHTML("afterend", `<p class="ch-more"><span>${left === null ? "Unlimited puzzles with Master" : left + " more puzzle" + (left === 1 ? "" : "s") + " left today"}</span><a href="puzzles.html">More puzzles</a></p>`);
    const finish = (ok, info) => {
      const m = byId("dMsg");
      m.innerHTML = ok ? "Solved! Come back tomorrow for a new one." : `Not this time. The best move was <b>${esc((info && info.best) || "")}</b>. A new puzzle comes tomorrow.`;
      m.className = "pz-msg " + (ok ? "good" : "bad"); ribbon(ok);
    };
    if (done !== undefined) {
      Board(byId("dBoard"), { side: () => null }).set(Chess.fromFEN(d.puzzle.fen), { flip: d.puzzle.fen.split(" ")[1] === "b" });
      finish(done.ok, done); return goals();
    }
    PuzzlePlayer(byId("dBoard"), d.puzzle, {
      progress: (t) => { byId("dMsg").textContent = t; byId("dMsg").className = "pz-msg info"; },
      done: (ok, info) => {
        daily.res = { [d.date]: { ok, best: info && info.best } }; // only keep today
        if (ok) { daily.streak = daily.last === yesterday || daily.last === d.date ? (daily.last === d.date ? daily.streak : daily.streak + 1) : 1; daily.last = d.date; daily.best = Math.max(daily.best || 0, daily.streak); }
        localStorage.setItem("rf-daily", JSON.stringify(daily));
        finish(ok, info); streak(); goals();
      },
    });
  }

  /* bot ladder: beat each bot to unlock the next challenge */
  function bots() {
    const beaten = load("rf-beaten", []), first = BOTS.findIndex((b, i) => !beaten.includes(i)), next = first >= canPlay ? -2 : first;
    const box = byId("botLadder");
    const rungs = BOTS.map(([n], i) => `<li class="${beaten.includes(i) ? "won" : i === next ? "next" : i >= canPlay ? "locked" : ""}"><span class="rung-p">${typeof pieceHTML === "function" ? pieceHTML(PIECE[n]) : n[0]}</span>${n}${beaten.includes(i) ? "<small>Beaten</small>" : i === next ? "<small>Your challenge</small>" : i >= canPlay ? "<small>Members</small>" : ""}</li>`).join("");
    if (next === -2) { box.innerHTML = `<ul class="ladder">${rungs}</ul><p><b>You beat the Pawn and Knight bots!</b> Members can take on the Bishop, Rook and Queen bots.</p><a class="btn btn-gold btn-sm" href="account.html?join=starter">See memberships</a> <a class="btn btn-ghost btn-sm" href="play.html?bot=1">Play the Knight bot again</a>`; return; }
    box.innerHTML = next < 0
      ? `<ul class="ladder">${rungs}</ul><p><b>You beat every bot!</b> Try the Queen bot again as Black.</p><a class="btn btn-gold btn-sm" href="play.html?bot=4">Play the Queen bot</a>`
      : `<ul class="ladder">${rungs}</ul><p>Beat the <b>${BOTS[next][0]} bot</b> (${BOTS[next][1].toLowerCase()}) to climb the ladder.</p><a class="btn btn-gold btn-sm" href="play.html?bot=${next}">Play the ${BOTS[next][0]} bot</a>`;
  }

  /* today's goals */
  function goals() {
    const list = [
      [daily.res[today] !== undefined, "Try the puzzle of the day", "#today"],
      [me.puzzlesToday >= 3, `Do 3 puzzles (${Math.min(3, me.puzzlesToday || 0)} of 3)`, "puzzles.html"],
      [load("rf-botday", "") === today, "Play a game against a bot", "play.html"],
      member && [load("rf-vsday", "") === today, "Play a game against another member", "versus.html"],
      homeworkLeft > 0 && [false, `Work on your homework (${homeworkLeft} left)`, "#hwPanel"],
      !member && [false, "Book a lesson with a coach", "book.html"],
    ].filter(Boolean);
    const n = list.filter((g) => g[0]).length;
    byId("goalFill").style.width = Math.round((n / list.length) * 100) + "%";
    byId("goalList").onclick = (e) => { const li = e.target.closest("li"), l = li && li.querySelector("a"); if (l && e.target !== l) l.click(); };
    byId("goalList").innerHTML = list.map(([ok, t, h]) => `<li class="${ok ? "ok" : ""}"><span class="tick" aria-hidden="true"></span>${ok ? t : `<a href="${h}">${t}</a>`}</li>`).join("") + (n === list.length ? `<li class="all-done">All done for today. Great work!</li>` : "");
  }

  /* next lesson countdown */
  async function nextLesson() {
    let b; try { b = (await api("/api/bookings")).bookings; } catch (e) { return; }
    try { homeworkLeft = ((await api("/api/assignments")).assignments || []).filter((a) => !a.done).length; } catch (e) {}
    goals();
    const up = b.filter((x) => (x.status === "paid" || (x.status === "confirmed" && x.kind !== "single")) && x.date >= today).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0];
    // the latest practice plan from a coach, so it is the first thing the family sees
    const pl = b.filter((x) => x.plan && x.status !== "canceled").sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time))[0];
    const planHTML = pl ? `<div class="bk-plan now-plan"><b>Your practice plan${pl.teacher ? " from " + esc(pl.teacher) : ""}</b><p>${esc(pl.plan)}</p></div>` : "";
    const box = byId("nextLesson");
    if (!up) { if (pl) { box.hidden = false; box.innerHTML = `<div><p class="eyebrow">Before your next lesson</p><h2>Keep practicing</h2></div>${planHTML}<a class="btn btn-gold plan-book" href="book.html">Book the next lesson</a>`; } return; }
    box.hidden = false;
    const [h, m] = up.time.split(":").map(Number), when = new Date(up.date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
    const days = Math.round((Date.parse(up.date) - Date.parse(today)) / 864e5);
    box.innerHTML = `<div><p class="eyebrow">Next lesson</p><h2>${days === 0 ? "Today" : days === 1 ? "Tomorrow" : "In " + days + " days"}</h2><p>${when}, ${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} CT${up.teacher ? " with " + esc(up.teacher) : ""}</p></div>`
      + (up.mode === "offline" ? `<small class="muted">In person. The place is shared in the WhatsApp group.</small>${window.SITE && SITE.whatsapp ? `<a class="btn btn-ghost" href="${SITE.whatsapp}" target="_blank" rel="noopener">Open the WhatsApp group</a>` : ""}` : up.joinable ? `<a class="btn btn-gold" href="class.html?room=${up.room}">Join class now</a>` : `<small class="muted">The Join button shows here 15 minutes before the start.</small>`) + planHTML;
  }

  streak(); bots(); goals(); puzzle(); nextLesson();
})();
