// Course list (buy) and course reader (lessons with puzzles or opening walk-throughs).
(async function () {
  const qs = new URLSearchParams(location.search), open = qs.get("c");
  if (qs.get("paid")) flash("Thank you! Your course is unlocking. If it does not open yet, refresh in a few seconds.", "good");
  await meReady;
  if (open) return reader(open);
  let data;
  try { data = await api("/api/courses"); } catch (e) { byId("courseList").innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  byId("courseList").innerHTML = data.courses.map((c) => `<article class="panel course"><h2>${esc(c.title)}</h2><p>${esc(c.desc)}</p><div class="course-meta"><span>${c.lessons.length} lessons</span>${c.puzzles ? `<span>${c.puzzles} puzzles, every one checked by the engine</span>` : ""}${c.lines ? `<span>${c.lines} openings step by step, with a quiz</span>` : ""}</div>
    <ol>${c.lessons.map((l) => `<li>${esc(l)}</li>`).join("")}</ol>
    <div class="buy">${c.owned ? `<span class="muted">${c.included ? "Included with Master" : "You own this course"}</span><a class="btn btn-gold" href="courses.html?c=${c.id}">Open course</a>`
      : `<a class="btn btn-ghost" href="courses.html?c=${c.id}">Try lesson 1 free</a><b>${c.price < c.fullPrice ? `<s>${money(c.fullPrice)}</s>` : ""}${money(c.price)}</b>${data.loggedIn ? `<button class="btn btn-gold" data-buy="${c.id}">Buy course</button>` : `<a class="btn btn-gold" href="signup.html?next=courses.html">Sign up to buy</a>`}`}</div></article>`).join("");
  byId("courseList").querySelectorAll("[data-buy]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { location.href = (await api("/api/checkout", { kind: "course", item: b.dataset.buy })).url; }
    catch (e) { flash(esc(e.message), "bad"); b.disabled = false; }
  }));

  async function reader(id) {
    byId("listView").hidden = true; byId("readView").hidden = false;
    let c, preview = false;
    try { const r = await api("/api/course/" + id); c = r.course; preview = !!r.preview; } catch (e) { flash(esc(e.message) + ` <a href="courses.html">See courses</a>`, "bad"); byId("readView").hidden = true; return; }
    byId("cTitle").textContent = c.title;
    if (preview) {
      const bar = document.createElement("div"); bar.className = "preview-bar";
      bar.innerHTML = `<span><b>Free preview.</b> Lesson 1 is free to try. Buy the course to unlock all ${c.lessons.length} lessons.</span><a class="btn btn-gold btn-sm" href="courses.html">See the price</a>`;
      byId("toc").parentElement.parentElement.insertBefore(bar, byId("toc").parentElement);
    }
    let cur = +(localStorage.getItem("rf-course-" + id) || 0), player = null;
    const toc = byId("toc"), PK = "rf-solved-" + id;
    const prog = () => { try { return JSON.parse(localStorage.getItem(PK) || "{}"); } catch (e) { return {}; } };
    const solved = (i, k) => (prog()[i] || []).includes(k);
    // progress is kept with the account (and in this browser), so a refresh or another device keeps it
    let pushT = null;
    const pushProgress = () => { if (preview) return; clearTimeout(pushT); pushT = setTimeout(() => api("/api/progress", { course: id, data: { solved: prog(), cur } }).catch(() => {}), 600); };
    const markSolved = (i, k) => { const p = prog(); p[i] = [...new Set([...(p[i] || []), k])]; localStorage.setItem(PK, JSON.stringify(p)); pushProgress(); };
    if (!preview) {
      try {
        const sv = (await api("/api/progress?course=" + encodeURIComponent(id))).data || {}, p = prog(), merged = { ...p };
        for (const [i, list] of Object.entries(sv.solved || {})) merged[i] = [...new Set([...(merged[i] || []), ...list])];
        localStorage.setItem(PK, JSON.stringify(merged));
        if (Number.isInteger(sv.cur) && !localStorage.getItem("rf-course-" + id)) cur = sv.cur;
        if (JSON.stringify(merged) !== JSON.stringify(sv.solved || {})) pushProgress();
      } catch (e) {}
    }
    const total = (l) => (l.type === "puzzle" ? 1 + (l.drills || []).length : 0);
    function drawToc() {
      const p = prog(), all = c.lessons.reduce((a, l) => a + total(l), 0), done = c.lessons.reduce((a, l, i) => a + Math.min(total(l), (p[i] || []).length), 0);
      toc.innerHTML = (all ? `<div class="toc-prog"><span>${done} of ${all} puzzles solved</span><i style="width:${Math.round((done / all) * 100)}%"></i></div>` : "") + c.lessons.map((l, i) => {
        const t = total(l), d = Math.min(t, (p[i] || []).length);
        if (l.locked) return `<button class="locked" disabled title="Buy the course to open this lesson">${i + 1}. ${esc(l.title)}<small>Locked</small></button>`;
        return `<button data-i="${i}" class="${i === cur ? "on" : ""}${t && d === t ? " done" : ""}">${i + 1}. ${esc(l.title)}${t ? `<small>${d}/${t}</small>` : ""}</button>`;
      }).join("");
      toc.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => show(+b.dataset.i)));
    }
    function show(i) {
      cur = Math.max(0, Math.min(c.lessons.length - 1, i)); if (c.lessons[cur].locked) cur = 0; if (!preview) { localStorage.setItem("rf-course-" + id, cur); pushProgress(); }
      drawToc();
      if (player) player.kill(); player = null;
      const L = c.lessons[cur], host = byId("lessonBoard"); host.innerHTML = ""; host.className = "";
      const T = byId("lessonText");
      const nav = `<div class="step-btns">${cur > 0 ? `<button class="btn btn-ghost btn-sm" data-go="-1">Previous lesson</button>` : ""}${preview ? `<a class="btn btn-gold btn-sm" href="courses.html">Unlock all lessons</a>` : cur < c.lessons.length - 1 ? `<button class="btn btn-gold btn-sm" data-go="1">Next lesson</button>` : ""}</div>`;
      if (L.type === "puzzle") {
        const items = [L, ...(L.drills || [])];
        let at = 0;
        T.innerHTML = `<h2>${esc(L.title)}</h2>${L.text}${items.length > 1 ? `<div class="drills" id="drills" aria-label="Puzzles in this lesson"></div>` : ""}<p class="task"><b>Your turn:</b> <span id="lTask"></span></p><div class="pz-msg" id="lMsg"></div><div class="step-btns"><button class="btn btn-ghost btn-sm" id="lRetry">Try again</button><button class="btn btn-ghost btn-sm" id="lShow">Show the answer</button><button class="btn btn-gold btn-sm" id="lNextP" hidden>Next puzzle</button></div>${nav}`;
        const drawChips = () => {
          const el = byId("drills"); if (!el) return;
          el.innerHTML = items.map((_, k) => `<button class="chip${k === at ? " on" : ""}${solved(cur, k) ? " ok" : ""}" data-k="${k}">${k === 0 ? "Example" : "Practice " + k}</button>`).join("");
          el.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => start(+b.dataset.k)));
        };
        const start = (k) => {
          at = k; const P = items[at];
          if (player) player.kill(); host.innerHTML = ""; host.className = "";
          byId("lTask").textContent = P.task; byId("lMsg").textContent = ""; byId("lMsg").className = "pz-msg"; byId("lNextP").hidden = true;
          drawChips();
          const mm = P.task.match(/Checkmate in (one|two|three|four)/);
          player = PuzzlePlayer(host, { fen: P.fen, line: P.line, answers: P.answers, mate: mm ? ["one", "two", "three", "four"].indexOf(mm[1]) + 1 : 0 }, {
            progress: (t) => { const m = byId("lMsg"); m.textContent = t; m.className = "pz-msg info"; },
            done: (ok, info) => {
              const m = byId("lMsg"); m.innerHTML = ok ? "Correct! Well done." : `${info.wrong ? "Not quite." : "Here it is."} The best move ${info.later ? "there " : ""}was <b>${esc(info.best)}</b>.${info.solution ? `<span class="sol-line">Full solution: <b>${esc(info.solution)}</b></span><button class="btn btn-ghost btn-sm sol-play" type="button">Play the solution</button>` : ""}`; m.className = "pz-msg " + (ok ? "good" : "bad");
              const pb = m.querySelector(".sol-play"), pl = player; if (pb) pb.onclick = () => { pb.disabled = true; pl.playSolution(() => (pb.disabled = false)); };
              if (ok) markSolved(cur, at);
              drawChips(); drawToc();
              if (at < items.length - 1) { byId("lNextP").hidden = false; byId("lNextP").onclick = () => start(at + 1); }
            },
          });
        };
        start(0);
        byId("lRetry").onclick = () => start(at);
        byId("lShow").onclick = () => player && player.skip();
      } else {
        const moves = L.moves.split(" "), states = [Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")], lasts = [[]];
        for (const san of moves) { const s = states[states.length - 1], m = Chess.legal(s).find((x) => Chess.san(s, x).replace(/[+#]/, "") === san.replace(/[+#]/, "")); if (!m) break; states.push(Chess.make(s, m)); lasts.push([m.from, m.to]); }
        let k = 0, quiz = null; // quiz = { miss } while the student plays the line from memory
        const board = Board(host, { side: () => states[k].turn, onMove: (m) => quizMove(m) });
        T.innerHTML = `<h2>${esc(L.title)}</h2>${L.text}<div class="move-note" id="mNote"></div><div class="step-btns" id="walkBtns"><button class="btn btn-ghost btn-sm" id="mStart">Start</button><button class="btn btn-ghost btn-sm" id="mPrev">Back</button><button class="btn btn-gold btn-sm" id="mNext">Next move</button><button class="btn btn-ghost btn-sm" id="mEnd">End</button></div>
          <div class="quiz-box"><button class="btn btn-ghost btn-sm" id="mQuiz">Quiz me: play the line from memory</button><div class="pz-msg" id="qMsg"></div></div>${nav}`;
        function quizMove(m) {
          if (!quiz || k >= states.length - 1) return;
          const want = lasts[k + 1], q = byId("qMsg");
          if (m.from === want[0] && m.to === want[1]) {
            step(k + 1);
            if (k >= states.length - 1) { q.innerHTML = quiz.miss ? `Line finished with ${quiz.miss} mistake${quiz.miss === 1 ? "" : "s"}. Try again to make it perfect.` : "Perfect! You played the whole line from memory."; q.className = "pz-msg " + (quiz.miss ? "info" : "good"); quiz = null; board.lock(true); byId("mQuiz").textContent = "Quiz me again"; }
            else { q.textContent = `Right! Move ${k} of ${states.length - 1}. Now play the next move.`; q.className = "pz-msg good"; board.lock(false); }
          } else {
            quiz.miss++;
            q.innerHTML = `Not this line. The move here is <b>${esc(moves[k])}</b>. Play it on the board.`; q.className = "pz-msg bad";
            board.set(states[k], { last: lasts[k], hint: want, flip: false }); board.lock(false);
          }
        }
        byId("mQuiz").onclick = () => { quiz = { miss: 0 }; step(0); board.lock(false); const q = byId("qMsg"); q.textContent = "Play the first move of the line on the board. Both sides are yours."; q.className = "pz-msg info"; };
        const step = (n) => {
          k = Math.max(0, Math.min(states.length - 1, n));
          board.set(states[k], { last: lasts[k], flip: false });
          if (!quiz) board.lock(true);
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
