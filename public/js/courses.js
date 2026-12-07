// Course list (buy) and course reader (lessons with puzzles or opening walk-throughs).
(async function () {
  const qs = new URLSearchParams(location.search), open = qs.get("c");
  if (qs.get("paid")) flash("Thank you! Your course is unlocking. If it does not open yet, refresh in a few seconds.", "good");
  await meReady;
  if (open) return reader(open);
  let data;
  try { data = await api("/api/courses"); } catch (e) { byId("courseList").innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  byId("courseList").innerHTML = data.courses.map((c) => `<article class="panel course"><h2>${esc(c.title)}</h2><p>${esc(c.desc)}</p>
    <ol>${c.lessons.map((l) => `<li>${esc(l)}</li>`).join("")}</ol>
    <div class="buy">${c.owned ? `<span class="muted">${c.included ? "Included with Master" : "You own this course"}</span><a class="btn btn-gold" href="courses.html?c=${c.id}">Open course</a>`
      : `<b>${c.price < c.fullPrice ? `<s>${money(c.fullPrice)}</s>` : ""}${money(c.price)}</b>${data.loggedIn ? `<button class="btn btn-gold" data-buy="${c.id}">Buy course</button>` : `<a class="btn btn-gold" href="signup.html?next=courses.html">Sign up to buy</a>`}`}</div></article>`).join("");
  byId("courseList").querySelectorAll("[data-buy]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { location.href = (await api("/api/checkout", { kind: "course", item: b.dataset.buy })).url; }
    catch (e) { flash(esc(e.message), "bad"); b.disabled = false; }
  }));

  async function reader(id) {
    byId("listView").hidden = true; byId("readView").hidden = false;
    if (!ME.user) return (location.href = "login.html?next=" + encodeURIComponent("courses.html?c=" + id));
    let c;
    try { c = (await api("/api/course/" + id)).course; } catch (e) { flash(esc(e.message) + ` <a href="courses.html">See courses</a>`, "bad"); byId("readView").hidden = true; return; }
    byId("cTitle").textContent = c.title;
    let cur = +(localStorage.getItem("rf-course-" + id) || 0), player = null;
    const toc = byId("toc");
    toc.innerHTML = c.lessons.map((l, i) => `<button data-i="${i}">${i + 1}. ${esc(l.title)}</button>`).join("");
    toc.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => show(+b.dataset.i)));
    function show(i) {
      cur = Math.max(0, Math.min(c.lessons.length - 1, i)); localStorage.setItem("rf-course-" + id, cur);
      toc.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === cur));
      if (player) player.kill(); player = null;
      const L = c.lessons[cur], host = byId("lessonBoard"); host.innerHTML = ""; host.className = "";
      const T = byId("lessonText");
      const nav = `<div class="step-btns">${cur > 0 ? `<button class="btn btn-ghost btn-sm" data-go="-1">Previous lesson</button>` : ""}${cur < c.lessons.length - 1 ? `<button class="btn btn-gold btn-sm" data-go="1">Next lesson</button>` : ""}</div>`;
      if (L.type === "puzzle") {
        T.innerHTML = `<h2>${esc(L.title)}</h2>${L.text}<p><b style="color:var(--paper)">Your turn:</b> ${esc(L.task)}</p><div class="pz-msg" id="lMsg"></div><div class="step-btns"><button class="btn btn-ghost btn-sm" id="lRetry">Try again</button><button class="btn btn-ghost btn-sm" id="lShow">Show the answer</button></div>${nav}`;
        const start = () => {
          if (player) player.kill(); host.innerHTML = ""; host.className = "";
          byId("lMsg").textContent = ""; byId("lMsg").className = "pz-msg";
          player = PuzzlePlayer(host, { fen: L.fen, line: L.line, answers: L.answers, mate: /Checkmate in (one|two|three)/.test(L.task) ? ["one", "two", "three"].indexOf(L.task.match(/in (\w+)/)[1]) + 1 : 0 }, {
            progress: (t) => { const m = byId("lMsg"); m.textContent = t; m.className = "pz-msg info"; },
            done: (ok, info) => { const m = byId("lMsg"); m.innerHTML = ok ? "Correct! Well done." : `${info.wrong ? "Not quite." : "Here it is."} The answer was <b>${esc(info.best)}</b>.`; m.className = "pz-msg " + (ok ? "good" : "bad"); },
          });
        };
        start();
        byId("lRetry").onclick = start;
        byId("lShow").onclick = () => player && player.skip();
      } else {
        const moves = L.moves.split(" "), states = [Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")], lasts = [[]];
        for (const san of moves) { const s = states[states.length - 1], m = Chess.legal(s).find((x) => Chess.san(s, x).replace(/[+#]/, "") === san.replace(/[+#]/, "")); if (!m) break; states.push(Chess.make(s, m)); lasts.push([m.from, m.to]); }
        const board = Board(host, { side: () => "w", onMove: () => {} });
        let k = 0;
        T.innerHTML = `<h2>${esc(L.title)}</h2>${L.text}<div class="move-note" id="mNote"></div><div class="step-btns"><button class="btn btn-ghost btn-sm" id="mStart">Start</button><button class="btn btn-ghost btn-sm" id="mPrev">Back</button><button class="btn btn-gold btn-sm" id="mNext">Next move</button><button class="btn btn-ghost btn-sm" id="mEnd">End</button></div>${nav}`;
        const step = (n) => {
          k = Math.max(0, Math.min(states.length - 1, n));
          board.set(states[k], { last: lasts[k], flip: false });
          const label = k ? `${Math.ceil(k / 2)}.${k % 2 ? "" : ".."} ${moves[k - 1]}` : "Starting position";
          byId("mNote").innerHTML = `<b>${label}</b>${L.notes && L.notes[k] ? " " + esc(L.notes[k]) : k ? "" : " Press Next move to step through the opening."}`;
        };
        step(0);
        byId("mStart").onclick = () => step(0); byId("mPrev").onclick = () => step(k - 1); byId("mNext").onclick = () => step(k + 1); byId("mEnd").onclick = () => step(states.length - 1);
      }
      T.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { show(cur + +b.dataset.go); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    }
    show(cur);
  }
})();
