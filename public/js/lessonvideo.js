// Lesson videos: the board plays the lesson by itself, with captions and an optional voice (the browser's own
// speech, free), like a teaching video. If the coach added a real video for the lesson, that plays instead.
const LV_PIECE = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const lvText = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.textContent.replace(/\s+/g, " ").trim(); };
const lvParas = (html) => { const d = document.createElement("div"); d.innerHTML = html || ""; const ps = [...d.querySelectorAll("p")].map((p) => p.textContent.replace(/\s+/g, " ").trim()).filter(Boolean); return ps.length ? ps : [lvText(html || "")].filter(Boolean); };

// a move in words, for the voice: "White's queen takes on f7. Checkmate."
function lvSay(s, m) {
  const who = s.turn === "w" ? "White" : "Black", after = Chess.make(s, m);
  let t;
  if (m.castle) t = `${who} castles ${m.castle === "k" ? "kingside" : "queenside"}.`;
  else {
    const pc = LV_PIECE[m.piece.toLowerCase()], sq = Chess.name(m.to);
    t = `${who}'s ${pc} ${m.cap ? "takes on" : "goes to"} ${sq}${m.promo ? " and becomes a " + LV_PIECE[m.promo.toLowerCase()] : ""}.`;
  }
  if (Chess.inCheck(after)) t += Chess.legal(after).length ? " Check." : " Checkmate.";
  return t;
}
const lvNum = (s, san) => `${s.full}.${s.turn === "w" ? "" : ".."} ${san}`;
function lvFind(s, u) { return Chess.legal(s).find((m) => Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "") === u || (u.length === 4 && Chess.name(m.from) + Chess.name(m.to) === u && (!m.promo || m.promo.toLowerCase() === "q"))); }

// turn a lesson into scenes: { s (position), last, cap (caption html), say (spoken text) }
function lvScenes(L) {
  const out = [], paras = lvParas(L.text);
  if (L.type === "opening") {
    let s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    out.push({ s, last: [], cap: `<b>${esc(L.title)}</b>`, say: L.title + "." });
    paras.forEach((p) => out.push({ s, last: [], cap: esc(p), say: p }));
    L.moves.split(" ").forEach((san, i) => {
      const m = Chess.legal(s).find((x) => Chess.san(s, x).replace(/[+#]/, "") === san.replace(/[+#]/, "")); if (!m) return;
      const note = L.notes && L.notes[i + 1], words = lvSay(s, m), label = lvNum(s, Chess.san(s, m));
      const n = Chess.make(s, m);
      out.push({ s: n, last: [m.from, m.to], cap: `<b>${esc(label)}</b> ${esc(note || "")}`, say: words + (note ? " " + note : ""), quick: !note });
      s = n;
    });
    out.push({ s, last: [], cap: "That is the line. Now try the quiz, then play it from memory in Practice.", say: "That is the line. Now try the quiz, then play it from memory in practice." });
    return out;
  }
  // puzzle lessons: the idea, the task, then the solution move by move
  let s = Chess.fromFEN(L.fen);
  out.push({ s, last: [], cap: `<b>${esc(L.title)}</b>`, say: L.title + "." });
  paras.forEach((p) => out.push({ s, last: [], cap: esc(p), say: p }));
  out.push({ s, last: [], cap: `<b>The example:</b> ${esc(L.task)} Look at the board and find the idea before the answer appears.`, say: "Here is the example. " + L.task + " Take a moment to find it yourself." , pause: 2500 });
  for (const u of L.line || []) {
    const m = lvFind(s, u); if (!m) break;
    const label = lvNum(s, Chess.san(s, m)), n = Chess.make(s, m);
    out.push({ s: n, last: [m.from, m.to], cap: `<b>${esc(label)}</b> ${esc(lvSay(s, m))}`, say: lvSay(s, m) });
    s = n;
  }
  out.push({ s, last: [], cap: "Now it is your turn. Take the quiz, then solve the practice puzzles.", say: "Now it is your turn. Take the quiz, then solve the practice puzzles." });
  return out;
}

function LessonVideo(host, L, hooks = {}) {
  const muted = new URLSearchParams(location.search).has("mute");
  const canSpeak = "speechSynthesis" in window && !muted;
  let voiceOn = canSpeak && localStorage.getItem("rf-voice") !== "0", speed = +(localStorage.getItem("rf-speed") || 1);
  const scenes = lvScenes(L);
  let at = 0, playing = false, timer = null, dead = false, ended = false, utter = null;
  host.innerHTML = `<div class="lv">
    ${L.video ? `<div class="lv-yt"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(L.video)}?rel=0&modestbranding=1" title="${esc(L.title)} video" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>
      <p class="lv-note">The coach's video for this lesson. <button class="link-btn" type="button" data-lv="board">Watch the board video instead</button></p>` : ""}
    <div class="lv-player"${L.video ? " hidden" : ""}>
      <div class="lv-screen"><div class="lv-board"></div><button class="lv-big" type="button" aria-label="Play the lesson video"><span></span></button></div>
      <div class="lv-cap" aria-live="polite"></div>
      <div class="lv-bar">
        <button class="lv-btn lv-play" type="button" aria-label="Play">Play</button>
        <button class="lv-btn" type="button" data-lv="restart" aria-label="Start again">Restart</button>
        <div class="lv-track" role="slider" aria-label="Video position" tabindex="0"><i></i></div>
        <span class="lv-time"></span>
        ${canSpeak ? `<button class="lv-btn" type="button" data-lv="voice"></button>` : ""}
        <button class="lv-btn" type="button" data-lv="speed"></button>
      </div>
    </div>
  </div>`;
  const q = (sel) => host.querySelector(sel);
  const board = Board(q(".lv-board"), { side: () => "w", onMove: () => {} });
  board.lock(true);
  const flip = L.type !== "opening" && scenes[0].s.turn === "b";
  const track = q(".lv-track");
  track.innerHTML = "<i></i>" + scenes.map((_, k) => `<b style="left:${(k / scenes.length) * 100}%"></b>`).join("");
  function labels() {
    const v = q('[data-lv="voice"]'); if (v) { v.textContent = voiceOn ? "Voice on" : "Voice off"; v.classList.toggle("on", voiceOn); }
    q('[data-lv="speed"]').textContent = speed + "x";
    q(".lv-play").textContent = playing ? "Pause" : ended ? "Replay" : "Play";
    q(".lv-big").hidden = playing;
    q(".lv-big").classList.toggle("replay", ended);
  }
  function draw() {
    const S = scenes[at];
    board.set(S.s, { last: S.last, flip });
    q(".lv-cap").innerHTML = S.cap;
    q(".lv-track i").style.width = ((at + 1) / scenes.length) * 100 + "%";
    q(".lv-time").textContent = `${at + 1} / ${scenes.length}`;
  }
  function stopTalk() { clearTimeout(timer); if (canSpeak) { try { speechSynthesis.cancel(); } catch (e) {} } utter = null; }
  function next() {
    if (dead || !playing) return;
    if (at >= scenes.length - 1) { playing = false; ended = true; labels(); if (hooks.onEnd) hooks.onEnd(); return; }
    at++; run();
  }
  function run() {
    stopTalk(); draw(); if (!playing) return;
    const S = scenes[at], plain = S.say || lvText(S.cap), extra = (S.pause || 0) / speed;
    const read = Math.max(S.quick ? 1100 : 2200, plain.length * (S.quick ? 40 : 62)) / speed;
    if (voiceOn) {
      utter = new SpeechSynthesisUtterance(plain); utter.rate = Math.min(2, 0.95 * speed); utter.lang = "en-US";
      const me = utter; let doneOnce = false;
      const go = () => { if (doneOnce || me !== utter) return; doneOnce = true; timer = setTimeout(next, 450 + extra); };
      utter.onend = go; utter.onerror = go;
      speechSynthesis.speak(utter);
      timer = setTimeout(go, read * 2.2 + 3000); // never get stuck if the voice stops early
    } else timer = setTimeout(next, read + extra);
  }
  function play() { if (ended) { at = 0; ended = false; } playing = true; labels(); run(); }
  function pause() { playing = false; stopTalk(); labels(); }
  q(".lv-play").onclick = () => (playing ? pause() : play());
  q(".lv-big").onclick = play;
  q('[data-lv="restart"]').onclick = () => { at = 0; ended = false; if (playing) run(); else draw(); labels(); };
  const v = q('[data-lv="voice"]'); if (v) v.onclick = () => { voiceOn = !voiceOn; localStorage.setItem("rf-voice", voiceOn ? "1" : "0"); labels(); if (playing) run(); };
  q('[data-lv="speed"]').onclick = () => { speed = speed >= 1.5 ? 1 : speed + 0.25; localStorage.setItem("rf-speed", speed); labels(); if (playing) run(); };
  const seek = (x) => { const r = track.getBoundingClientRect(); at = Math.max(0, Math.min(scenes.length - 1, Math.floor(((x - r.left) / r.width) * scenes.length))); ended = false; if (playing) run(); else draw(); labels(); };
  track.onclick = (e) => seek(e.clientX);
  track.onkeydown = (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { at = Math.max(0, Math.min(scenes.length - 1, at + (e.key === "ArrowRight" ? 1 : -1))); ended = false; if (playing) run(); else draw(); labels(); e.preventDefault(); } };
  const sw = q('[data-lv="board"]'); if (sw) sw.onclick = () => { q(".lv-yt").remove(); sw.parentElement.remove(); q(".lv-player").hidden = false; };
  draw(); labels();
  return { kill() { dead = true; playing = false; stopTalk(); }, scenes: scenes.length };
}
