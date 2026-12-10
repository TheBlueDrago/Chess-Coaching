// Puzzle trainer: free accounts get 5 a day, Starter 25, Master unlimited (counted by the server).
(async function () {
  const me = await meReady, gate = byId("gate");
  const lockScreen = (title, text, btns) => (gate.innerHTML = `<div class="panel lockbox"><h2>${title}</h2><p>${text}</p>${btns}</div>`);
  if (!me.user) return lockScreen("Log in to play puzzles", "A free account gets 5 puzzles every day. Starter members get 25, and Master members get unlimited puzzles.", `<a class="btn btn-gold" href="login.html?next=puzzles.html">Log in</a><a class="btn btn-ghost" href="signup.html?next=puzzles.html">Sign up</a>`);
  byId("trainer").hidden = false;
  let player = null, level = "all", streak = 0, solvedCount = 0, curId = null;
  const drawStats = (s, change) => { if (!s) return; byId("pzStats").innerHTML = `<div><b>${s.rating}${change ? `<i class="${change > 0 ? "up" : "down"}">${change > 0 ? "+" : ""}${change}</i>` : ""}</b><span>Puzzle rating</span></div><div><b>${s.solved}</b><span>Solved</span></div><div><b>${s.streak}</b><span>Streak</span></div><div><b>${s.best}</b><span>Best streak</span></div>`; };
  const WORDS = ["one", "two", "three", "four"];
  // today's results on this device, for the row of dots
  const dayCT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  let dayRes = (() => { try { const j = JSON.parse(localStorage.getItem("rf-pz-day")); return j && j.d === dayCT ? j.r : []; } catch (e) { return []; } })();
  const nextIn = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value])); const m = 24 * 60 - (+p.hour * 60 + +p.minute); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min"; };
  const drawDots = (used, limit) => {
    const box = byId("pzDots"); if (!limit || limit > 30) { box.innerHTML = ""; return; }
    box.innerHTML = Array.from({ length: limit }, (_, i) => `<span class="${i < dayRes.length ? (dayRes[i] ? "ok" : "miss") : i === used - 1 ? "now" : ""}"></span>`).join("");
  };
  let lastUsed = 0, lastLimit = 0;
  const ribbon = (ok, txt) => { const r = byId("pzResult"); if (ok === null) { r.hidden = true; return; } r.hidden = false; r.className = "dp-result " + (ok ? "good" : "bad"); r.innerHTML = `<b>${ok ? "Solved" : "Missed"}</b>${txt ? `<small>${txt}</small>` : ""}`; };
  const msg = (t, k) => { const m = byId("pzMsg"); m.innerHTML = t; m.className = "pz-msg " + (k || ""); };
  async function next() {
    if (player) player.kill();
    byId("pzNext").hidden = true; byId("pzSkip").hidden = false; msg("", ""); ribbon(null);
    const host = byId("pzBoard"); host.innerHTML = ""; host.className = "";
    let r;
    try { r = await api("/api/puzzle?kind=" + level); }
    catch (e) {
      byId("pzTask").textContent = e.data && e.data.limit ? "That's all for today" : "Puzzles";
      if (e.data && e.data.limit) { byId("pzCount").textContent = "New puzzles in " + nextIn(); drawDots(0, dayRes.length); }
      msg(esc(e.message) + (e.data && e.data.limit ? ` <a href="account.html" style="color:var(--gold-2)">${e.data.free ? "See memberships" : "Upgrade to Master"}</a>` : ""), "bad");
      byId("pzSkip").hidden = true; return;
    }
    const P = r.puzzle, side = P.fen.split(" ")[1] === "w" ? "White" : "Black"; curId = r.id; drawStats(r.stats);
    byId("pzCount").textContent = r.limit ? `Puzzle ${r.used} of ${r.limit} today` : `Puzzle ${r.used} today`;
    lastUsed = r.used; lastLimit = r.limit; if (dayRes.length > r.used - 1) dayRes = dayRes.slice(0, Math.max(0, r.used - 1)); drawDots(r.used, r.limit);
    byId("pzTask").innerHTML = `<span class="dp-task pz-task ${side === "White" ? "dp-w" : "dp-b"}"><span class="side-dot ${side === "White" ? "w" : "b"}" aria-hidden="true"></span><span><b>${side} to move</b><small>${P.mate ? "Checkmate in " + WORDS[P.mate - 1] : "Win material"}</small></span></span>`;
    player = PuzzlePlayer(host, P, {
      progress: (t) => msg(t, "info"),
      done: (ok, info) => {
        if (curId !== null) { const id = curId; curId = null; api("/api/puzzle/result", { id, ok }).then((x) => x.ok && drawStats(x.stats, x.change)).catch(() => {}); }
        dayRes.push(!!ok); localStorage.setItem("rf-pz-day", JSON.stringify({ d: dayCT, r: dayRes })); drawDots(lastUsed + 1, lastLimit); ribbon(!!ok, lastLimit && lastUsed >= lastLimit ? "Done for today" : "");
        if (ok) { streak++; solvedCount++; msg(["Solved!", "Correct!", "Nicely done!", "That's it!"][solvedCount % 4], "good"); }
        else {
          streak = 0;
          msg(`${info.wrong ? "Not quite." : "Here is the answer."} The best move ${info.later ? "there " : ""}was <b>${esc(info.best)}</b>.${info.solution ? `<span class="sol-line">Full solution: <b>${esc(info.solution)}</b></span><button class="btn btn-ghost btn-sm sol-play" type="button">Play the solution</button>` : ""}`, "bad");
          const pb = document.querySelector(".sol-play"), pl = player; if (pb) pb.onclick = () => { pb.disabled = true; pl.playSolution(() => (pb.disabled = false)); };
        }
        byId("pzStreak").textContent = streak >= 2 ? `${streak} in a row!` : "";
        byId("pzSkip").hidden = true; byId("pzNext").hidden = false; byId("pzNext").focus({ preventScroll: true });
      },
    });
  }
  byId("pzSkip").onclick = () => player && player.skip();
  byId("pzNext").onclick = next;
  byId("lvlSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    level = b.dataset.l; byId("lvlSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  }));
  next();
})();
