// Members' puzzle trainer: Starter gets 25 a day, Master unlimited (counted by the server).
(async function () {
  const me = await meReady, gate = byId("gate");
  const lockScreen = (title, text, btns) => (gate.innerHTML = `<div class="panel lockbox"><h2>${title}</h2><p>${text}</p>${btns}</div>`);
  if (!me.user) return lockScreen("Puzzles are for members", "Log in to your account to train with puzzles every day.", `<a class="btn btn-gold" href="login.html?next=puzzles.html">Log in</a><a class="btn btn-ghost" href="signup.html?next=puzzles.html">Sign up</a>`);
  if (me.user.plan === "none") return lockScreen("Puzzles are for members", "Starter gives you 25 puzzles a day, and Master gives you unlimited puzzles, plus weekly classes and the bots.", `<a class="btn btn-gold" href="account.html?join=starter">See memberships</a>`);
  byId("trainer").hidden = false;
  let player = null, level = "all", streak = 0, solvedCount = 0, curId = null;
  const drawStats = (s, change) => { if (!s) return; byId("pzStats").innerHTML = `<div><b>${s.rating}${change ? `<i class="${change > 0 ? "up" : "down"}">${change > 0 ? "+" : ""}${change}</i>` : ""}</b><span>Puzzle rating</span></div><div><b>${s.solved}</b><span>Solved</span></div><div><b>${s.streak}</b><span>Streak</span></div><div><b>${s.best}</b><span>Best streak</span></div>`; };
  const WORDS = ["one", "two", "three"];
  const msg = (t, k) => { const m = byId("pzMsg"); m.innerHTML = t; m.className = "pz-msg " + (k || ""); };
  async function next() {
    if (player) player.kill();
    byId("pzNext").hidden = true; byId("pzSkip").hidden = false; msg("", "");
    const host = byId("pzBoard"); host.innerHTML = ""; host.className = "";
    let r;
    try { r = await api("/api/puzzle?kind=" + level); }
    catch (e) {
      byId("pzTask").textContent = e.data && e.data.limit ? "That's all for today" : "Puzzles";
      msg(esc(e.message) + (e.data && e.data.limit ? ` <a href="account.html" style="color:var(--gold-2)">Upgrade to Master</a>` : ""), "bad");
      byId("pzSkip").hidden = true; return;
    }
    const P = r.puzzle, side = P.fen.split(" ")[1] === "w" ? "White" : "Black"; curId = r.id; drawStats(r.stats);
    byId("pzCount").textContent = r.limit ? `Puzzle ${r.used} of ${r.limit} today` : `Puzzle ${r.used} today`;
    byId("pzTask").textContent = P.mate ? `${side} to move. Checkmate in ${WORDS[P.mate - 1]}.` : `${side} to move and win material.`;
    player = PuzzlePlayer(host, P, {
      progress: (t) => msg(t, "info"),
      done: (ok, info) => {
        if (curId !== null) { const id = curId; curId = null; api("/api/puzzle/result", { id, ok }).then((x) => x.ok && drawStats(x.stats, x.change)).catch(() => {}); }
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
