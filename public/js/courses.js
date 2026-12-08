// Course list (buy) and course reader (lessons with puzzles or opening walk-throughs).
(async function () {
  const qs = new URLSearchParams(location.search), open = qs.get("c");
  if (qs.get("paid")) flash("Thank you! Your course is unlocking. If it does not open yet, refresh in a few seconds.", "good");
  await meReady;
  if (open) return reader(open);
  let data;
  try { data = await api("/api/courses"); } catch (e) { byId("courseList").innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  byId("courseList").innerHTML = data.courses.map((c) => `<article class="panel course"><h2>${esc(c.title)}</h2><p>${esc(c.desc)}</p><div class="course-meta"><span>${c.lessons.length} lessons</span><span>A video and a quiz in every lesson</span>${c.puzzles ? `<span>${c.puzzles} puzzles, every one checked by the engine</span>` : ""}${c.lines ? `<span>${c.lines} openings step by step, with a quiz</span>` : ""}</div>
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
    const pushProgress = () => { if (preview) return; clearTimeout(pushT); pushT = setTimeout(() => api("/api/progress", { course: id, data: { solved: prog(), cur, steps: steps() } }).catch(() => {}), 600); };
    const SK = "rf-steps-" + id;
    const steps = () => { try { return JSON.parse(localStorage.getItem(SK) || "{}"); } catch (e) { return {}; } };
    const setStep = (i, patch) => { const a = steps(); a[i] = { ...(a[i] || {}), ...patch }; localStorage.setItem(SK, JSON.stringify(a)); pushProgress(); drawToc(); };
    const markSolved = (i, k) => { const p = prog(); p[i] = [...new Set([...(p[i] || []), k])]; localStorage.setItem(PK, JSON.stringify(p)); pushProgress(); };
    if (!preview) {
      try {
        const sv = (await api("/api/progress?course=" + encodeURIComponent(id))).data || {}, p = prog(), merged = { ...p };
        for (const [i, list] of Object.entries(sv.solved || {})) merged[i] = [...new Set([...(merged[i] || []), ...list])];
        localStorage.setItem(PK, JSON.stringify(merged));
        if (Number.isInteger(sv.cur) && !localStorage.getItem("rf-course-" + id)) cur = sv.cur;
        const st = steps(), sst = sv.steps || {};
        for (const [i, v] of Object.entries(sst)) { const m = st[i] || {}; st[i] = { v: m.v || v.v || 0, q: Math.max(m.q || 0, v.q || 0), qn: Math.max(m.qn || 0, v.qn || 0) }; }
        localStorage.setItem(SK, JSON.stringify(st));
        if (JSON.stringify(merged) !== JSON.stringify(sv.solved || {}) || JSON.stringify(st) !== JSON.stringify(sst)) pushProgress();
      } catch (e) {}
    }
    const total = (l) => (l.type === "puzzle" ? 1 + (l.drills || []).length : 0);
    function drawToc() {
      const p = prog(), all = c.lessons.reduce((a, l) => a + total(l), 0), done = c.lessons.reduce((a, l, i) => a + Math.min(total(l), (p[i] || []).length), 0);
      const S = steps(), isFull = (l, i) => { const t = total(l), st = S[i] || {}; return !!(st.v && st.qn && (!t || Math.min(t, (p[i] || []).length) === t)); };
      const fin = c.lessons.filter((l, i) => !l.locked && isFull(l, i)).length;
      toc.innerHTML = `<div class="toc-prog"><span>${fin} of ${c.lessons.length} lessons finished${all ? ` &middot; ${done} of ${all} puzzles` : ""}</span><i style="width:${Math.round((fin / c.lessons.length) * 100)}%"></i></div>` + c.lessons.map((l, i) => {
        const t = total(l), d = Math.min(t, (p[i] || []).length), st = S[i] || {}, full = isFull(l, i);
        const n = (st.v ? 1 : 0) + (st.qn ? 1 : 0) + (t && d === t ? 1 : 0), max = t ? 3 : 2;
        if (l.locked) return `<button class="locked" disabled title="Buy the course to open this lesson">${i + 1}. ${esc(l.title)}<small>Locked</small></button>`;
        return `<button data-i="${i}" class="${i === cur ? "on" : ""}${full ? " done" : ""}" title="Video${st.v ? " watched" : ""}, quiz${st.qn ? ` ${st.q}/${st.qn}` : ""}${t ? `, ${d} of ${t} puzzles` : ""}">${i + 1}. ${esc(l.title)}<small>${full ? "Done" : `${n}/${max} steps`}</small></button>`;
      }).join("");
      toc.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { step = null; show(+b.dataset.i); }));
    }
    function show(i, step) {
      cur = Math.max(0, Math.min(c.lessons.length - 1, i)); if (c.lessons[cur].locked) cur = 0; if (!preview) { localStorage.setItem("rf-course-" + id, cur); pushProgress(); }
      drawToc();
      if (player) player.kill(); player = null;
      const L = c.lessons[cur], host = byId("lessonBoard"); host.innerHTML = ""; host.className = "";
      const T = byId("lessonText"), st = steps()[cur] || {};
      step = step || (!st.v ? "video" : !st.qn ? "quiz" : "practice");
      const tabs = `<div class="lsteps" role="tablist">${[["video", "Video", st.v], ["quiz", "Quiz", st.qn], ["practice", "Practice", total(L) && Math.min(total(L), (prog()[cur] || []).length) === total(L)]].map(([k, n, ok]) => `<button role="tab" type="button" data-step="${k}" class="${k === step ? "on" : ""}${ok ? " ok" : ""}" aria-selected="${k === step}">${n}${k === "quiz" && st.qn ? ` <small>${st.q}/${st.qn}</small>` : ""}</button>`).join("")}</div>`;
      const wire = () => { T.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => show(cur, b.dataset.step))); T.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { show(cur + +b.dataset.go); window.scrollTo({ top: 0, behavior: "smooth" }); })); };
      if (step === "video") {
        T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs}<p class="muted lv-howto">Watch the lesson: the board plays it for you, with captions${"speechSynthesis" in window ? " and a voice you can turn off" : ""}. You can pause, go back, or click the bar to jump.</p><details class="lv-notes"><summary>Read the lesson notes</summary>${L.text || ""}</details><div class="step-btns"><button class="btn btn-gold btn-sm" data-step="quiz">Next: the quiz</button></div>`;
        player = LessonVideo(host, L, { onEnd: () => { setStep(cur, { v: 1 }); const b = T.querySelector(".lsteps [data-step=video]"); if (b) b.classList.add("ok"); } });
        T.querySelector('[data-step="quiz"].btn').addEventListener("click", () => setStep(cur, { v: 1 }), { capture: true });
        if (L.video) setStep(cur, { v: 1 });
        wire(); return;
      }
      if (step === "quiz") { runQuiz(L, T, host, tabs, wire); return; }
      const nav = `<div class="step-btns">${cur > 0 ? `<button class="btn btn-ghost btn-sm" data-go="-1">Previous lesson</button>` : ""}${preview ? `<a class="btn btn-gold btn-sm" href="courses.html">Unlock all lessons</a>` : cur < c.lessons.length - 1 ? `<button class="btn btn-gold btn-sm" data-go="1">Next lesson</button>` : ""}</div>`;
      if (L.type === "puzzle") {
        const items = [L, ...(L.drills || [])];
        let at = 0;
        T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs}${items.length > 1 ? `<div class="drills" id="drills" aria-label="Puzzles in this lesson"></div>` : ""}<p class="task"><b>Your turn:</b> <span id="lTask"></span></p><div class="pz-msg" id="lMsg"></div><div class="step-btns"><button class="btn btn-ghost btn-sm" id="lRetry">Try again</button><button class="btn btn-ghost btn-sm" id="lShow">Show the answer</button><button class="btn btn-gold btn-sm" id="lNextP" hidden>Next puzzle</button></div>${nav}`;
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
        T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs}<div class="move-note" id="mNote"></div><div class="step-btns" id="walkBtns"><button class="btn btn-ghost btn-sm" id="mStart">Start</button><button class="btn btn-ghost btn-sm" id="mPrev">Back</button><button class="btn btn-gold btn-sm" id="mNext">Next move</button><button class="btn btn-ghost btn-sm" id="mEnd">End</button></div>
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
      wire();
    }

    // ---------- the quiz: idea questions plus "find the move" on the board ----------
    const shuffle = (a) => { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    function boardQs(L) {
      const out = [];
      if (L.type === "opening") {
        const moves = L.moves.split(" "); let s = Chess.fromFEN(START); const states = [];
        for (const san of moves) { const m = Chess.legal(s).find((x) => Chess.san(s, x).replace(/[+#]/, "") === san.replace(/[+#]/, "")); if (!m) break; states.push({ s, m }); s = Chess.make(s, m); }
        const keys = Object.keys(L.notes || {}).map(Number).filter((k) => k > 2 && k <= states.length);
        for (const k of shuffle(keys).slice(0, 2).sort((a, b) => a - b)) {
          const { s: here, m } = states[k - 1], right = Chess.san(here, m);
          const others = Chess.scoreMoves(here, 1).map((x) => Chess.san(here, x.m)).filter((x) => x !== right).slice(0, 6);
          const prior = moves.slice(0, k - 1).map((mv, j) => (j % 2 ? "" : j / 2 + 1 + ".") + mv).join(" ").replace(/\. /g, ".");
          out.push({ board: true, s: here, move: m, q: `In the line you learned (${prior || "start"}), what does ${here.turn === "w" ? "White" : "Black"} play now?`, a: [right, ...shuffle(others).slice(0, 3)], ok: 0, why: L.notes[k] || "" });
        }
        return out;
      }
      for (const P of [L, ...(L.drills || []).slice(0, 1)]) {
        const here = Chess.fromFEN(P.fen), first = lvFind(here, (P.line || P.answers || [])[0] || ""); if (!first) continue;
        const ok = new Set(P.answers || []), mm = (P.task || "").match(/Checkmate in (one|two)/), n = mm ? (mm[1] === "one" ? 1 : 2) : 0;
        const ranked = Chess.scoreMoves(here, 2), top = ranked[0] ? ranked[0].v : 0;
        const wrong = ranked.filter((x) => { const u = Chess.name(x.m.from) + Chess.name(x.m.to); if (ok.has(u) || u === Chess.name(first.from) + Chess.name(first.to)) return false; if (x.v >= top - 60 || x.v > Chess.MATE - 100) return false; if (n && Chess.mateIn(Chess.make(here, x.m), n)) return false; return true; });
        const tempting = wrong.filter((x) => x.m.cap || Chess.inCheck(Chess.make(here, x.m))), rest = wrong.filter((x) => !tempting.includes(x));
        const picks = [...shuffle(tempting), ...shuffle(rest)].slice(0, 3).map((x) => Chess.san(here, x.m));
        if (picks.length < 2) continue;
        out.push({ board: true, s: here, move: first, q: `${P.task} What is the best move?`, a: [Chess.san(here, first), ...picks], ok: 0, why: "" });
      }
      return out;
    }
    function runQuiz(L, T, host, tabs, wire) {
      const idea = (L.quiz || []).map((x) => ({ ...x })), qs = [...idea, ...boardQs(L)].map((x) => { const right = x.a[x.ok], a = shuffle([...x.a]); return { ...x, a, ok: a.indexOf(right) }; });
      const base = L.type === "opening" ? Chess.fromFEN(START) : Chess.fromFEN(L.fen);
      const board = Board(host, { side: () => "w", onMove: () => {} }); board.lock(true);
      let k = 0, score = 0;
      const flipFor = (s) => L.type !== "opening" && s.turn === "b";
      function ask() {
        const Q = qs[k], s = Q.board ? Q.s : base;
        board.set(s, { last: [], flip: flipFor(s) });
        T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs}<p class="side-meta">Question ${k + 1} of ${qs.length}${Q.board ? " &middot; on the board" : ""}</p><p class="lq-q">${esc(Q.q)}</p><div class="lq-choices">${Q.a.map((t, j) => `<button class="lq-c" type="button" data-j="${j}">${esc(t)}</button>`).join("")}</div><div class="pz-msg" id="lqMsg"></div><div class="step-btns"><button class="btn btn-gold btn-sm" id="lqNext" hidden>${k < qs.length - 1 ? "Next question" : "See my score"}</button></div>`;
        wire();
        T.querySelectorAll(".lq-c").forEach((b) => (b.onclick = () => {
          const j = +b.dataset.j, right = j === Q.ok; if (right) score++;
          T.querySelectorAll(".lq-c").forEach((x, xi) => { x.disabled = true; if (xi === Q.ok) x.classList.add("ok"); else if (xi === j) x.classList.add("bad"); });
          const m = byId("lqMsg"); m.className = "pz-msg " + (right ? "good" : "bad");
          m.innerHTML = (right ? "Correct!" : `Not quite. The answer is <b>${esc(Q.a[Q.ok])}</b>.`) + (Q.why ? " " + esc(Q.why) : "");
          if (Q.board) board.set(Chess.make(Q.s, Q.move), { last: [Q.move.from, Q.move.to], flip: flipFor(Q.s) });
          const nb = byId("lqNext"); nb.hidden = false; nb.onclick = () => { k++; k < qs.length ? ask() : finish(); };
        }));
      }
      function finish() {
        const best = steps()[cur] || {}; if (!best.qn || score >= (best.q || 0)) setStep(cur, { q: score, qn: qs.length });
        const t = byId("lessonText"), st2 = steps()[cur] || {};
        board.set(base, { last: [], flip: flipFor(base) });
        const tabs2 = t.querySelector(".lsteps") ? t.querySelector(".lsteps").outerHTML : tabs;
        T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs2}<div class="lq-score"><b>${score} of ${qs.length}</b><span>${score === qs.length ? "Perfect score!" : score >= qs.length * 0.6 ? "Good work." : "Watch the video again and have another go."}</span>${st2.qn ? `<small>Your best: ${st2.q} of ${st2.qn}</small>` : ""}</div><div class="step-btns"><button class="btn btn-ghost btn-sm" id="lqAgain">Try the quiz again</button><button class="btn btn-gold btn-sm" data-step="practice">Next: practice</button></div>`;
        wire(); byId("lqAgain").onclick = () => show(cur, "quiz");
      }
      if (!qs.length) { T.innerHTML = `<h2>${esc(L.title)}</h2>${tabs}<p class="muted">No quiz for this lesson.</p><div class="step-btns"><button class="btn btn-gold btn-sm" data-step="practice">Next: practice</button></div>`; wire(); return; }
      player = { kill() {} };
      ask();
    }
    let step = null;
    show(cur);
  }
})();
