// The online classroom: video call (person to person, WebRTC), the coach's shared board, chat,
// raise hand, screen share, the coach's "please unmute / show your camera" requests, and quizzes.
(async function () {
  const qs = new URLSearchParams(location.search), room = qs.get("room") || "";
  const auth = qs.get("t") ? "&t=" + encodeURIComponent(qs.get("t")) + "&e=" + encodeURIComponent(qs.get("e") || "") : "";
  const $ = (id) => document.getElementById(id);
  const fmtT = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  const fmtD = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  let info = null, me = null, ws = null, iceServers = [{ urls: "stun:stun.cloudflare.com:3478" }], leaving = false;
  let local = { stream: new MediaStream(), mic: true, cam: true, screen: null, hand: false };
  const peers = new Map(); // people I have a video connection with (same room): id -> { pc, name, role, el, stream, state, pending: [] }
  const roster = new Map(); // everyone in the class, in any breakout room: id -> { id, uid, name, role, cohost, group, state }
  const isHost = () => me && (me.role === "coach" || me.cohost);
  let bo = { open: false, count: 0 };

  function toast(t, ms = 4000) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms); }

  /* ---------- lobby ---------- */
  async function loadInfo() {
    const r = await fetch("/api/class/info?room=" + encodeURIComponent(room) + auth, { credentials: "same-origin" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      $("clTitle").textContent = j.title || "Online class";
      if (j.date) $("clWhen").textContent = `${fmtD(j.date)}, ${fmtT(j.time)} CT`;
      const m = $("clMsg"); m.hidden = false; m.textContent = j.error || "This class can't be opened.";
      if (/opens 15 minutes/.test(j.error || "")) m.insertAdjacentHTML("beforeend", " <a href=\"puzzles.html\" target=\"_blank\" rel=\"noopener\">Warm up with a puzzle</a> while you wait.");
      if (/opens 15 minutes/.test(j.error || "")) setTimeout(loadInfo, 30000); // check again until it opens
      return false;
    }
    info = j; $("clMsg").hidden = true;
    $("clTitle").textContent = j.title; $("clWhen").textContent = `${fmtD(j.date)}, ${fmtT(j.time)} CT, ${j.len} minutes`;
    $("roomTitle").textContent = j.title;
    $("joinBtn").disabled = false;
    return true;
  }
  async function startMedia() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: { width: { ideal: 640 }, height: { ideal: 480 } } });
      s.getTracks().forEach((t) => local.stream.addTrack(t));
    } catch (e) {
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => local.stream.addTrack(t)); local.cam = false; toast("No camera found, or it is blocked. You can still join with sound."); }
      catch (e2) { local.mic = false; local.cam = false; toast("Your camera and microphone are blocked. You can still watch, chat and do quizzes."); }
    }
    $("preview").srcObject = local.stream; drawLobby();
    if (me) { for (const p of peers.values()) attachLocal(p.pc); selfTile(); drawBar(); sendState(); }
  }
  const audioTrack = () => local.stream.getAudioTracks()[0] || null;
  const camTrack = () => local.stream.getVideoTracks()[0] || null;
  function drawLobby() {
    $("lobMic").classList.toggle("on", local.mic); $("lobMic").textContent = local.mic ? "Microphone on" : "Microphone off";
    $("lobCam").classList.toggle("on", local.cam); $("lobCam").textContent = local.cam ? "Camera on" : "Camera off";
    $("previewOff").hidden = local.cam && !!camTrack();
    if (audioTrack()) audioTrack().enabled = local.mic;
    if (camTrack()) camTrack().enabled = local.cam;
  }
  $("lobMic").onclick = () => { if (!audioTrack()) return toast("No microphone found."); local.mic = !local.mic; drawLobby(); };
  $("lobCam").onclick = () => { if (!camTrack()) return toast("No camera found."); local.cam = !local.cam; drawLobby(); };

  /* ---------- the call ---------- */
  function connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${location.host}/api/class/ws?room=${encodeURIComponent(room)}${auth}`);
    $("netState").textContent = "Connecting...";
    ws.onopen = () => { $("netState").textContent = "Connected"; $("netState").classList.add("ok"); };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } onMsg(m); };
    ws.onclose = (e) => {
      $("netState").textContent = "Reconnecting..."; $("netState").classList.remove("ok");
      for (const id of [...peers.keys()]) dropPeer(id);
      if (leaving) return;
      if (e.code === 4001) { showLeft("The coach ended the class", "Thanks for coming!"); return studentWrap(); }
      if (e.code === 4003) return showLeft("You were removed", "The coach removed you from this class.");
      if (e.code === 1006 && me && me.role !== "coach" && !navigator.onLine) { /* offline: keep trying */ }
      if (e.code === 4000) return showLeft("Opened in another tab", "This class is open in another tab or device.");
      setTimeout(() => { if (!leaving) connect(); }, 2000);
    };
  }
  const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const sendState = () => send({ t: "state", mic: local.mic, cam: local.cam, hand: local.hand, screen: !!local.screen });

  function onMsg(m) {
    switch (m.t) {
      case "welcome":
        me = m.you; sendState();
        roster.clear(); for (const p of m.peers) roster.set(p.id, { ...p, state: { mic: p.mic, cam: p.cam, hand: p.hand, screen: p.screen } });
        bo = m.breakout || { open: false, count: 0 };
        if (me.role === "coach" && /^b\d+$/.test(room)) loadLesson();
        $("coachPanel").hidden = me.role !== "coach"; $("coachBoardTools").hidden = me.role !== "coach"; $("hand").hidden = me.role === "coach";
        // the coach hosts; students get a simpler view without the host controls
        document.body.classList.toggle("role-coach", me.role === "coach"); document.body.classList.toggle("role-student", me.role !== "coach");
        $("roleBadge").textContent = me.role === "coach" ? "Host" : "Student"; $("share").hidden = me.role !== "coach";
        const savedName = localStorage.getItem("rf-class-name"); if (savedName && savedName !== me.name) { me.name = savedName; send({ t: "rename", name: savedName }); }
        selfTile();
        syncGroup(); applyRole();
        if (m.board) showBoard(m.board); else if (me.role === "coach") pushBoard();
        namesLocked = !!m.namesLocked; $("lockNames").checked = namesLocked; $("rename").hidden = me.role !== "coach" && namesLocked;
        strokes = m.strokes || []; drawWho = m.drawWho || "coach"; moveWho = m.moveWho || "coach"; moveColor = m.moveColor || ""; drawPerm(); redraw();
        $("chatLog").innerHTML = ""; (m.chat || []).forEach(addChat);
        showQuiz(m.quiz);
        drawPeople();
        break;
      case "join": roster.set(m.peer.id, { ...m.peer, state: { mic: m.peer.mic, cam: m.peer.cam, hand: m.peer.hand, screen: m.peer.screen } }); syncGroup(); drawPeople(); drawPerm(); toast(m.peer.name + " joined", 2500); break;
      case "leave": { const p = roster.get(m.id); if (p) toast(p.name + " left", 2500); roster.delete(m.id); dropPeer(m.id); drawPeople(); drawPerm(); updateStage(); break; }
      case "state": { const r = roster.get(m.id); if (r) Object.assign(r.state, m); const p = peers.get(m.id); if (!p && r) drawPeople(); if (p) { Object.assign(p.state, m); drawTile(p); drawPeople(); updateStage(); if (m.hand && me.role === "coach") toast(p.name + " raised their hand"); } break; }
      case "signal": onSignal(m.from, m.data); break;
      case "chat": addChat(m.line, true); break;
      case "names": namesLocked = m.locked; if (me.role !== "coach") { $("rename").hidden = m.locked; if (m.refused) { me.name = m.name; selfTile(); toast("The coach turned off name changes."); } else toast(m.locked ? "The coach turned off name changes." : "You can change your name again."); } break;
      case "rename": if (me && m.id === me.id) { if (m.name !== me.name) { me.name = m.name; localStorage.setItem("rf-class-name", m.name); selfTile(); toast("The coach changed your name to " + m.name); } break; } { const r = roster.get(m.id); if (r) r.name = m.name; const p = peers.get(m.id); if (!p) drawPeople(); if (p) { toast(p.name + " is now " + m.name, 2500); p.name = m.name; p.el.querySelector(".cl-off").textContent = initials(m.name); drawTile(p); drawPeople(); drawPerm(); } break; }
      case "board": showBoard(m.board); break;
      case "draw": strokes.push(m.stroke); paint(m.stroke); break;
      case "draw-clear": strokes = []; redraw(); break;
      case "draw-who": drawWho = m.who; drawPerm(); break;
      case "move-who": moveWho = m.who; moveColor = m.color || ""; drawPerm(); if (bs) { board.set(bs, { flip: myFlip() }); board.lock(!canMove()); drawArrows(); } break;
      case "ask": askPopup(m.what); break;
      case "muted": if (local.mic) { setMic(false); toast("The coach muted you. Unmute when you want to talk."); } break;
      case "camoff": if (local.cam) { setCam(false); toast("The coach turned off your video. Turn it back on when you want."); } break;
      case "removed": break;
      case "lower": if (local.hand) { local.hand = false; drawBar(); sendState(); } break;
      case "quiz": showQuiz(m.quiz); if (m.timeUp && m.quiz && !coach) toast("Time is up. The quiz is over."); break;
      case "quiz-mine": if (quiz) { quiz.mine = m.mine; drawQuizHead(); } break;
      case "quiz-scores": if (quiz) { quiz.scores = m.scores; drawScores(); } break;
      case "ended": break;
      case "groups": {
        const was = me.group || 0;
        for (const [id, g] of Object.entries(m.groups)) { if (id === me.id) me.group = g; const r = roster.get(id); if (r) r.group = g; }
        bo = { open: m.open, count: m.count };
        syncGroup(); drawBreakout(); drawPeople();
        if ((me.group || 0) !== was) toast(me.group ? "You are now in breakout room " + me.group + "." : "You are back in the main room.");
        break;
      }
      case "cohost": {
        if (m.id === me.id) { me.cohost = m.on; applyRole(); toast(m.on ? "The coach made you a co-host. You can now mute, rename and help manage people." : "You are no longer a co-host."); }
        const r = roster.get(m.id); if (r) r.cohost = m.on; const p = peers.get(m.id); if (p) { p.cohost = m.on; drawTile(p); } drawPeople();
        break;
      }
      case "help": toast(m.name + " is asking for help in breakout room " + m.group + ".", 8000); break;
    }
  }

  function addPeer(p) {
    if (peers.has(p.id)) return;
    const el = document.createElement("div"); el.className = "cl-tile";
    el.innerHTML = `<video autoplay playsinline></video><span class="cl-off">${esc(initials(p.name))}</span><span class="cl-name"></span>`;
    $("videos").appendChild(el);
    const peer = { id: p.id, uid: p.uid, name: p.name, role: p.role, cohost: !!p.cohost, el, stream: new MediaStream(), state: p.state || { mic: p.mic, cam: p.cam, hand: p.hand, screen: p.screen }, pending: [], pc: null };
    el.querySelector("video").srcObject = peer.stream;
    peers.set(p.id, peer); makePc(peer); drawTile(peer);
  }
  const initials = (n) => String(n || "?").split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  function makePc(peer) {
    const pc = new RTCPeerConnection({ iceServers });
    peer.pc = pc;
    pc.onicecandidate = (e) => { if (e.candidate) send({ t: "signal", to: peer.id, data: { candidate: e.candidate } }); };
    pc.ontrack = (e) => { peer.stream.addTrack(e.track); e.track.onunmute = () => drawTile(peer); drawTile(peer); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") { try { pc.restartIce(); } catch (e) {} } };
  }
  // one audio and one video line per person; turning things on and off swaps the track, no new call needed
  function attachLocal(pc) {
    const tr = pc.getTransceivers();
    const a = tr.find((t) => t.receiver.track.kind === "audio"), v = tr.find((t) => t.receiver.track.kind === "video");
    if (a) { a.direction = "sendrecv"; a.sender.replaceTrack(audioTrack()); }
    if (v) { v.direction = "sendrecv"; v.sender.replaceTrack(local.screen || (local.cam ? camTrack() : null)); }
  }
  async function call(id) { // the newcomer calls everyone already in the class
    const peer = peers.get(id); if (!peer) return;
    peer.pc.addTransceiver("audio", { direction: "sendrecv" }); peer.pc.addTransceiver("video", { direction: "sendrecv" });
    attachLocal(peer.pc);
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    send({ t: "signal", to: id, data: { sdp: peer.pc.localDescription } });
  }
  async function onSignal(from, d) {
    let peer = peers.get(from);
    if (!peer) { const r = roster.get(from); if (r && (r.group || 0) === (me.group || 0)) { addPeer(r); peer = peers.get(from); } else return; }
    const pc = peer.pc;
    try {
      if (d.sdp) {
        await pc.setRemoteDescription(d.sdp);
        if (d.sdp.type === "offer") { attachLocal(pc); await pc.setLocalDescription(await pc.createAnswer()); send({ t: "signal", to: from, data: { sdp: pc.localDescription } }); }
        for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      } else if (d.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(d.candidate).catch(() => {}); else peer.pending.push(d.candidate);
      }
    } catch (e) {}
  }
  // video goes only between people in the same room (main room or a breakout room)
  function syncGroup() {
    const g = me ? me.group || 0 : 0;
    for (const id of [...peers.keys()]) { const r = roster.get(id); if (!r || (r.group || 0) !== g) dropPeer(id); }
    for (const r of roster.values()) if ((r.group || 0) === g && !peers.has(r.id)) { addPeer(r); if (me.id < r.id) call(r.id); }
    $("boBanner").hidden = !g; $("boBannerText").textContent = g ? "You are in breakout room " + g + (me.role === "coach" ? " (visiting)." : ". The coach can come in, or bring everyone back.") : "";
    $("boHelp").hidden = !g || isHost();
    updateStage();
  }
  function dropPeer(id) { const p = peers.get(id); if (!p) return; try { p.pc.close(); } catch (e) {} p.el.remove(); peers.delete(id); }
  function eachVideoSender(track) { for (const p of peers.values()) { const t = p.pc.getTransceivers().find((x) => x.receiver.track.kind === "video"); if (t) t.sender.replaceTrack(track).catch(() => {}); } }

  function selfTile() {
    let el = $("selfTile");
    if (!el) { el = document.createElement("div"); el.id = "selfTile"; el.className = "cl-tile self"; el.innerHTML = `<video autoplay playsinline muted></video><span class="cl-off"></span><span class="cl-name"></span>`; $("videos").prepend(el); }
    el.querySelector("video").srcObject = local.screen ? new MediaStream([local.screen]) : local.stream;
    el.querySelector(".cl-off").textContent = initials(me ? me.name : "You");
    el.classList.toggle("nocam", !(local.screen || (local.cam && camTrack())));
    el.querySelector(".cl-name").innerHTML = `${esc(me ? me.name : "You")} (you)${local.mic ? "" : ' <i class="cl-muted">Muted</i>'}${local.hand ? ' <i class="cl-handi">Hand up</i>' : ""}`;
  }
  function drawTile(p) {
    const s = p.state, hasVideo = p.stream.getVideoTracks().some((t) => t.readyState === "live" && !t.muted);
    p.el.classList.toggle("nocam", !(s.cam || s.screen) || !hasVideo);
    p.el.classList.toggle("hand", !!s.hand);
    p.el.querySelector(".cl-name").innerHTML = `${esc(p.name)}${p.role === "coach" && p.name !== "Coach" ? " (coach)" : p.cohost ? " (co-host)" : ""}${s.mic ? "" : ' <i class="cl-muted">Muted</i>'}${s.hand ? ' <i class="cl-handi">Hand up</i>' : ""}${s.screen ? ' <i class="cl-handi">Sharing screen</i>' : ""}`;
  }

  /* ---------- bottom bar ---------- */
  function setMic(on) { if (on && !audioTrack()) return toast("No microphone found, or it is blocked."); local.mic = on; if (audioTrack()) audioTrack().enabled = on; drawBar(); sendState(); }
  async function setCam(on) {
    if (on && !camTrack()) {
      try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } } }); local.stream.addTrack(s.getVideoTracks()[0]); }
      catch (e) { return toast("Your camera is blocked or missing."); }
    }
    local.cam = on;
    if (camTrack()) camTrack().enabled = on;
    if (!local.screen) eachVideoSender(on ? camTrack() : null);
    drawBar(); sendState();
  }
  async function toggleShare() {
    if (local.screen) { local.screen.stop(); local.screen = null; eachVideoSender(local.cam ? camTrack() : null); drawBar(); sendState(); updateStage(); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
      local.screen = s.getVideoTracks()[0];
      local.screen.onended = () => { if (local.screen) toggleShare(); };
      eachVideoSender(local.screen); drawBar(); sendState(); showScreen = true; updateStage();
    } catch (e) { if (e && e.name !== "NotAllowedError") toast("Screen sharing is not available on this device."); }
  }
  function drawBar() {
    const set = (id, on, a, b) => { $(id).classList.toggle("off", !on); $(id).querySelector(".lbl").textContent = on ? a : b; };
    set("mic", local.mic, "Mute", "Unmute"); set("cam", local.cam, "Stop video", "Start video");
    $("share").classList.toggle("active", !!local.screen); $("share").querySelector(".lbl").textContent = local.screen ? "Stop sharing" : "Share screen";
    $("hand").classList.toggle("active", local.hand); $("hand").querySelector(".lbl").textContent = local.hand ? "Lower hand" : "Raise hand";
    selfTile();
  }
  let namesLocked = false;
  $("lockNames").onchange = () => send({ t: "names", locked: $("lockNames").checked });
  $("rename").onclick = () => {
    const n = (prompt("Your name in this class:", me ? me.name : "") || "").replace(/\s+/g, " ").trim().slice(0, 40); if (!n || !me) return;
    me.name = n; localStorage.setItem("rf-class-name", n); send({ t: "rename", name: n }); selfTile(); toast("Your name is now " + n);
  };
  $("mic").onclick = () => setMic(!local.mic);
  $("cam").onclick = () => setCam(!local.cam);
  $("share").onclick = toggleShare;
  $("hand").onclick = () => { local.hand = !local.hand; drawBar(); sendState(); };
  $("leave").onclick = () => { if (me && me.role === "coach") { if (!confirm("Leave the class? (End class closes it for everyone.)")) return; } showLeft("You left the class", "You can rejoin while the class is on."); };
  function showLeft(title, msg) {
    leaving = true; try { ws && ws.close(); } catch (e) {}
    for (const id of [...peers.keys()]) dropPeer(id);
    local.stream.getTracks().forEach((t) => t.stop()); local.stream = new MediaStream();
    if (local.screen) { local.screen.stop(); local.screen = null; }
    $("room").hidden = true; $("left").hidden = false; $("leftTitle").textContent = title; $("leftMsg").textContent = msg;
  }
  $("rejoin").onclick = () => location.reload();
  // after a lesson, take the coach straight to writing the practice plan
  function planLink() {
    const m = /^b(\d+)$/.exec(room); if (!m || $("planAfter")) return;
    const a = document.createElement("a"); a.id = "planAfter"; a.className = "btn btn-gold"; a.href = "admin.html?plan=" + m[1]; a.textContent = "Write the practice plan";
    const hw = document.createElement("a"); hw.className = "btn btn-ghost"; hw.href = "admin.html?hw=" + m[1]; hw.textContent = "Give homework";
    $("rejoin").replaceWith(a); a.after(hw); const dash = document.querySelector("#left a[href=\"account.html\"]"); if (dash) { dash.href = "admin.html"; dash.textContent = "Coach dashboard"; }
    $("leftMsg").textContent = "You ended the class for everyone. Write the practice plan now while the lesson is fresh: the family sees it on their account.";
  }

  // a student after the coach ends a lesson: the practice plan (if the coach wrote it in class) and the next step
  async function studentWrap() {
    const m = /^b(\d+)$/.exec(room); if (!m || $("planBox")) return;
    $("rejoin").hidden = true;
    const box = document.createElement("div"); box.id = "planBox"; box.className = "cl-plan-after";
    let plan = "";
    try { const j = await api("/api/bookings"); const b = (j.bookings || []).find((x) => x.id === +m[1]); plan = (b && b.plan) || ""; } catch (e) {}
    box.innerHTML = plan
      ? `<small>Your practice plan</small><p>${esc(plan)}</p>`
      : `<p class="muted">Your coach will write a short practice plan. It shows on your dashboard, and the family gets it by email.</p>`;
    const moves = $("bMoves").textContent.trim(), note = $("boardNote").textContent.trim();
    if (moves) {
      box.insertAdjacentHTML("beforeend", `<small style="margin-top:12px">From the board${note ? ": " + esc(note) : ""}</small><p class="cl-end-moves">${esc(moves)}</p><button class="btn btn-ghost btn-sm" type="button" id="copyMoves">Copy the moves</button>`);
      box.querySelector("#copyMoves").onclick = () => navigator.clipboard && navigator.clipboard.writeText(moves).then(() => toast("Moves copied."), () => {});
    }
    $("leftMsg").after(box);
    const row = $("left").querySelector(".cl-row");
    if (row && !row.querySelector('a[href="book.html"]')) row.insertAdjacentHTML("beforeend", `<a class="btn btn-gold" href="puzzles.html">Practice now</a><a class="btn btn-ghost" href="book.html">Book the next lesson</a>`);
  }

  /* ---------- the coach's requests ---------- */
  function askPopup(what) {
    $("askText").textContent = what === "cam" ? "The coach is asking you to turn on your camera." : "The coach is asking you to unmute your microphone.";
    $("askModal").hidden = false;
    $("askYes").onclick = () => { $("askModal").hidden = true; what === "cam" ? setCam(true) : setMic(true); };
    $("askNo").onclick = () => ($("askModal").hidden = true);
  }
  function applyRole() {
    const host = isHost(), coach = me.role === "coach";
    $("coachPanel").hidden = !host;
    document.querySelectorAll(".host-only").forEach((el) => (el.hidden = !coach));
    $("endClass").hidden = !coach;
    $("roleBadge").textContent = coach ? "Host" : me.cohost ? "Co-host" : "Student";
    document.body.classList.toggle("role-coach", host); document.body.classList.toggle("role-student", !host);
    $("rename").hidden = !host && namesLocked;
    drawPeople(); drawBreakout(); drawPerm();
  }
  function drawPeople() {
    if (!isHost()) return;
    const coach = me.role === "coach";
    const list = [...roster.values()].filter((p) => p.role !== "coach");
    $("peopleList").innerHTML = list.length ? list.map((p) => {
      const s = p.state || {}, room = bo.open ? '<select data-move="' + p.id + '">' + Array.from({ length: bo.count + 1 }, (_, g) => '<option value="' + g + '"' + ((p.group || 0) === g ? " selected" : "") + ">" + (g ? "Room " + g : "Main room") + "</option>").join("") + "</select>" : "";
      return '<div class="cl-person"><b>' + esc(p.name) + (p.cohost ? ' <i class="cl-handi">Co-host</i>' : "") + '</b><small>' + (s.mic ? "Mic on" : "Muted") + ", " + (s.cam ? "camera on" : "camera off") + (s.hand ? ", hand up" : "") + (p.group ? ", room " + p.group : "") + '</small><div class="cl-row">'
        + (s.mic ? '<button class="btn btn-ghost btn-sm" data-mute="' + p.id + '">Mute</button>' : '<button class="btn btn-ghost btn-sm" data-ask="mic" data-to="' + p.id + '">Ask to unmute</button>')
        + (s.cam ? '<button class="btn btn-ghost btn-sm" data-camoff="' + p.id + '">Stop video</button>' : '<button class="btn btn-ghost btn-sm" data-ask="cam" data-to="' + p.id + '">Ask for camera</button>')
        + (s.hand ? '<button class="btn btn-ghost btn-sm" data-lower="' + p.id + '">Lower hand</button>' : "")
        + '<button class="btn btn-ghost btn-sm" data-rename="' + p.id + '">Rename</button>'
        + (coach ? '<button class="btn btn-ghost btn-sm" data-cohost="' + p.id + '" data-on="' + (p.cohost ? 0 : 1) + '">' + (p.cohost ? "Remove co-host" : "Make co-host") + "</button>" : "")
        + '<button class="btn btn-ghost btn-sm cl-danger" data-remove="' + p.id + '">Remove</button>' + (coach ? room : "") + "</div></div>";
    }).join("") : '<p class="muted">No students here yet.</p>';
    const L = $("peopleList");
    L.querySelectorAll("[data-ask]").forEach((b) => (b.onclick = () => { send({ t: "ask", to: b.dataset.to, what: b.dataset.ask }); toast("Asked. They will see a popup."); }));
    L.querySelectorAll("[data-mute]").forEach((b) => (b.onclick = () => send({ t: "mute", to: b.dataset.mute })));
    L.querySelectorAll("[data-camoff]").forEach((b) => (b.onclick = () => send({ t: "camoff", to: b.dataset.camoff })));
    L.querySelectorAll("[data-lower]").forEach((b) => (b.onclick = () => send({ t: "lower", to: b.dataset.lower })));
    L.querySelectorAll("[data-rename]").forEach((b) => (b.onclick = () => { const p = roster.get(b.dataset.rename); const n = (prompt("New name for " + (p ? p.name : "this student") + ":", p ? p.name : "") || "").trim().slice(0, 40); if (n) send({ t: "rename", to: b.dataset.rename, name: n }); }));
    L.querySelectorAll("[data-cohost]").forEach((b) => (b.onclick = () => send({ t: "cohost", to: b.dataset.cohost, on: b.dataset.on === "1" })));
    L.querySelectorAll("[data-remove]").forEach((b) => (b.onclick = () => { const p = roster.get(b.dataset.remove); if (confirm("Remove " + (p ? p.name : "this person") + " from the class? They can't come back to this class.")) send({ t: "remove", to: b.dataset.remove }); }));
    L.querySelectorAll("[data-move]").forEach((s) => (s.onchange = () => send({ t: "breakout", move: s.dataset.move, group: +s.value })));
  }
  function drawBreakout() {
    if (!me || me.role !== "coach") return;
    $("boOpenRow").hidden = bo.open;
    if (!bo.open) { $("boRooms").innerHTML = ""; return; }
    const rooms = Array.from({ length: bo.count + 1 }, (_, g) => g);
    $("boRooms").innerHTML = rooms.map((g) => { const who = [...roster.values()].filter((p) => p.role !== "coach" && (p.group || 0) === g).map((p) => esc(p.name)); return '<div class="cl-roomcard' + ((me.group || 0) === g ? " here" : "") + '"><b>' + (g ? "Room " + g : "Main room") + "</b><small>" + (who.length ? who.join(", ") : "Nobody") + "</small>" + ((me.group || 0) === g ? '<span class="muted">You are here</span>' : '<button class="btn btn-ghost btn-sm" data-visit="' + g + '">' + (g ? "Join room" : "Go back") + "</button>") + "</div>"; }).join("") + '<button class="btn btn-gold btn-sm" id="boClose" type="button">Close rooms: everyone back</button>';
    $("boRooms").querySelectorAll("[data-visit]").forEach((b) => (b.onclick = () => send({ t: "visit", group: +b.dataset.visit })));
    $("boClose").onclick = () => send({ t: "breakout-close" });
  }
  $("boOpen").onclick = () => { if (![...roster.values()].some((p) => p.role !== "coach")) return toast("No students here yet."); send({ t: "breakout", count: +$("boCount").value || 2 }); };
  $("boHelp").onclick = () => { send({ t: "help" }); toast("The coach was told you need help."); };
  $("muteAll").onclick = () => { send({ t: "mute", to: "all" }); toast("Everyone was muted."); };
  $("endClass").onclick = () => { if (confirm("End the class for everyone?")) { send({ t: "end" }); setTimeout(() => { showLeft("Class ended", "You ended the class for everyone."); planLink(); }, 300); } };

  /* ---------- chat ---------- */
  function addChat(l, live) {
    const d = document.createElement("p"); d.className = "cl-msg" + (l.role === "coach" ? " coach" : "");
    if (me && me.role !== "coach" && (l.group || 0) !== (me.group || 0)) return;
    d.innerHTML = `${l.group && me && me.role === "coach" ? '<i class="cl-room-tag">Room ' + l.group + "</i> " : ""}<b>${esc(l.from)}${l.role === "coach" && l.from !== "Coach" ? " (coach)" : ""}</b> ${esc(l.text)}`;
    if (me && me.role === "coach" && l.role !== "coach" && /^My idea: /.test(l.text) && window.rfLoadGame) {
      const line = l.text.slice(9), btn = document.createElement("button"); btn.type = "button"; btn.className = "link-btn"; btn.textContent = " Load it";
      btn.onclick = () => { if (!window.rfLoadGame(line, l.from + "'s idea")) toast("That line starts from another position, so it can't be loaded."); };
      d.appendChild(btn);
    }
    $("chatLog").appendChild(d); $("chatLog").scrollTop = $("chatLog").scrollHeight;
    if (live && l.from !== (me && me.name)) { const r = $("chatLog").getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || !r.height) toast(l.from + ": " + (l.text.length > 80 ? l.text.slice(0, 80) + "..." : l.text), 3500); }
  }
  $("chatForm").onsubmit = (e) => { e.preventDefault(); const v = $("chatIn").value.trim(); if (!v) return; send({ t: "chat", text: v }); $("chatIn").value = ""; };

  /* ---------- the shared board (the coach moves, everyone sees) ---------- */
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  let bs = Chess.fromFEN(START), bHist = [], bLast = [], bSans = [], ahead = [], bArrows = [], arrowFen = "", bFlip = false, answerMode = null;
  const board = Board($("sharedBoard"), { side: () => (me && me.role !== "coach" && moveColor && !trying ? moveColor : bs.turn), onMove: (m) => (me && me.role === "coach" ? coachMove(m) : studentMove(m)) });
  let trying = false, classBoard = null, tryStart = null;
  function setTrying(on) {
    trying = on; $("tryBtn").textContent = on ? "Back to the class board" : "Try moves"; $("tryBtn").classList.toggle("btn-gold", on); $("tryBtn").classList.toggle("btn-ghost", !on);
    $("sharedBoard").classList.toggle("trying", on); $("shareIdea").hidden = true;
    drawArrows(); // the coach's arrows belong to the class board
    if (on) { tryStart = { s: bs, sans: bSans.slice() }; board.lock(false); $("boardNote").textContent = "Only you see these moves. The class board is waiting."; }
    else if (classBoard) showBoard(classBoard); else { bs = tryStart.s; bSans = tryStart.sans; board.set(bs, { last: [] }); board.lock(!canMove()); drawMoves(); }
  }
  $("tryBtn").onclick = () => setTrying(!trying);
  // the student puts the line they tried in the chat; the coach can load it on the class board
  $("shareIdea").onclick = () => { const t = $("bMoves").textContent.trim(); if (!t) return; send({ t: "chat", text: ("My idea: " + t).slice(0, 480) }); $("shareIdea").hidden = true; toast("Sent to the chat."); };
  function studentMove(m) { // the server checks it and sends the board to everyone
    if (trying) { bSans.push(Chess.san(bs, m)); bs = Chess.make(bs, m); board.set(bs, { last: [m.from, m.to] }); board.lock(false); drawMoves(); $("shareIdea").hidden = bSans.length <= tryStart.sans.length; return; }
    bSans.push(Chess.san(bs, m)); bs = Chess.make(bs, m); board.set(bs, { last: [m.from, m.to] }); board.lock(true); drawMoves();
    send({ t: "bmove", uci: uci(m) });
  }
  board.set(bs, { last: [], flip: false }); board.lock(true);
  function drawMoves() { // numbered moves of the line on the board, like 3... a6 4. Ba4
    const other = (t) => (t === "w" ? "b" : "w"), len = bSans.length;
    const first = len % 2 === 0 ? bs.turn : other(bs.turn), blacks = first === "w" ? Math.floor(len / 2) : Math.ceil(len / 2);
    let n = Math.max(1, (bs.full || 1) - blacks), out = "";
    bSans.forEach((m, k) => { const c = k % 2 === 0 ? first : other(first); if (c === "w") out += `<b>${n}.</b> `; else if (k === 0) out += `<b>${n}...</b> `; out += esc(m) + " "; if (c === "b") n++; });
    $("bMoves").innerHTML = out.trim();
  }
  function drawArrows() {
    const flipped = me && me.role === "coach" ? bFlip : myFlip();
    const xy = (n) => { const f = "abcdefgh".indexOf(n[0]), r = +n[1] - 1; return flipped ? [7 - f + 0.5, r + 0.5] : [f + 0.5, 7 - r + 0.5]; };
    $("arrowShapes").innerHTML = trying ? "" : bArrows.map(([a, b]) => {
      const [x1, y1] = xy(a), [x2, y2] = xy(b);
      if (a === b) return `<circle cx="${x1}" cy="${y1}" r=".44" fill="none" stroke="rgba(94,194,122,.85)" stroke-width=".07"/>`;
      const len = Math.hypot(x2 - x1, y2 - y1), ex = x2 - ((x2 - x1) / len) * 0.3, ey = y2 - ((y2 - y1) / len) * 0.3;
      return `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="rgba(94,194,122,.85)" stroke-width=".16" stroke-linecap="round" marker-end="url(#arrowHead)"/>`;
    }).join("");
  }
  function pushBoard() {
    const fenNow = Chess.toFEN(bs); if (fenNow !== arrowFen) { if (arrowFen) bArrows = []; arrowFen = fenNow; } drawArrows(); if ($("bFwd")) $("bFwd").disabled = !ahead.length; if (me && me.role === "coach") $("boardNote").textContent = $("bNote").value; if (me && me.role === "coach") send({ t: "board", fen: Chess.toFEN(bs), last: bLast, flip: bFlip, note: $("bNote").value, moves: bSans, arrows: bArrows }); drawMoves(); }
  function coachMove(m) {
    if (answerMode) return finishQuizFromBoard(m);
    if (ahead.length && Chess.san(bs, m) === ahead[0]) ahead.shift(); else ahead = [];
    bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bSans.push(Chess.san(bs, m)); bs = Chess.make(bs, m); bLast = [Chess.name(m.from), Chess.name(m.to)];
    board.set(bs, { last: [m.from, m.to] }); board.lock(false); pushBoard();
  }
  function showBoard(b) {
    classBoard = b;
    if (trying) return; // shown when the student goes back to the class board
    bArrows = Array.isArray(b.arrows) ? b.arrows : []; arrowFen = b.fen || "";
    if (me && me.role === "coach" && b.by) { bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); ahead = []; }
    try { bs = Chess.fromFEN(b.fen); } catch (e) { return; }
    if (me && me.role === "coach") bLast = b.last || [];
    bSans = Array.isArray(b.moves) ? b.moves.slice() : []; drawMoves();
    bFlip = !!b.flip;
    const sq = (n) => "abcdefgh".indexOf(n[0]) + (8 - +n[1]) * 8;
    board.set(bs, { last: (b.last || []).length === 2 ? b.last.map(sq) : [], flip: myFlip() });
    board.lock(!canMove()); drawArrows();
    $("boardNote").textContent = (b.by && !(me && b.by === me.name) ? b.by + " moved. " : "") + (b.note || "");
    if (me && me.role === "coach") $("bNote").value = b.note || "";
  }
  // the coach draws arrows (right-drag) and circles (right-click) that everyone sees
  let arrowFrom = null;
  const sqName = (e) => { const t = document.elementFromPoint(e.clientX, e.clientY), b = t && t.closest && t.closest("#sharedBoard .sq"); return b ? Chess.name(b._i) : null; };
  $("sharedBoard").addEventListener("contextmenu", (e) => { if (me && me.role === "coach") e.preventDefault(); });
  $("sharedBoard").addEventListener("pointerdown", (e) => { if (e.button === 2 && me && me.role === "coach") arrowFrom = sqName(e); });
  // Arrow button (for touch screens): tap a square, then another (or the same one for a circle)
  let arrowMode = false, tapFrom = null;
  const toggleArrow = (from, to) => { const k = bArrows.findIndex((x) => x[0] === from && x[1] === to); if (k >= 0) bArrows.splice(k, 1); else bArrows.push([from, to]); if (bArrows.length > 16) bArrows.shift(); arrowFen = Chess.toFEN(bs); pushBoard(); };
  $("bArrow").onclick = () => { arrowMode = !arrowMode; tapFrom = null; $("bArrow").classList.toggle("btn-gold", arrowMode); $("bArrow").classList.toggle("btn-ghost", !arrowMode); $("sharedBoard").classList.toggle("arrowing", arrowMode); if (arrowMode) toast("Tap a square, then where the arrow goes. Tap Arrow again to move pieces."); };
  $("sharedBoard").addEventListener("pointerdown", (e) => {
    if (!arrowMode || e.button > 0) return;
    e.stopPropagation(); e.preventDefault();
    const n = sqName(e); if (!n) return;
    if (!tapFrom) { tapFrom = n; const b = [...document.querySelectorAll("#sharedBoard .sq")].find((x) => Chess.name(x._i) === n); if (b) b.classList.add("arrow-from"); return; }
    document.querySelectorAll("#sharedBoard .arrow-from").forEach((x) => x.classList.remove("arrow-from"));
    toggleArrow(tapFrom, n); tapFrom = null;
  }, true);
  window.addEventListener("pointerup", (e) => {
    if (e.button !== 2 || !arrowFrom) return;
    const to = sqName(e), from = arrowFrom; arrowFrom = null; if (!to) return;
    const k = bArrows.findIndex((x) => x[0] === from && x[1] === to);
    if (k >= 0) bArrows.splice(k, 1); else bArrows.push([from, to]);
    if (bArrows.length > 16) bArrows.shift();
    arrowFen = Chess.toFEN(bs); pushBoard();
  });
  $("bStart").onclick = () => { bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bs = Chess.fromFEN(START); bLast = []; bSans = []; ahead = []; board.set(bs, { last: [] }); board.lock(false); pushBoard(); };
  function stepBack() {
    const h = bHist.pop(); if (!h) return;
    const lastSan = bSans[bSans.length - 1];
    if (lastSan && (h.sans || []).length === bSans.length - 1) ahead.unshift(lastSan); else ahead = [];
    bs = h.s; bLast = h.last; bSans = h.sans || [];
    board.set(bs, { last: bLast.length === 2 ? [Chess.sq(bLast[0]), Chess.sq(bLast[1])] : [] }); board.lock(false); pushBoard();
  }
  function stepFwd() {
    if (!ahead.length) return;
    const m = Chess.legal(bs).find((x) => Chess.san(bs, x) === ahead[0]); if (!m) { ahead = []; pushBoard(); return; }
    ahead.shift(); bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bSans.push(Chess.san(bs, m)); bs = Chess.make(bs, m); bLast = [Chess.name(m.from), Chess.name(m.to)];
    board.set(bs, { last: [m.from, m.to] }); board.lock(false); pushBoard();
  }
  $("bUndo").onclick = stepBack;
  $("bFwd").onclick = stepFwd;
  document.addEventListener("keydown", (e) => {
    if (!me || me.role !== "coach" || answerMode || (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]"))) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); stepBack(); } else if (e.key === "ArrowRight") { e.preventDefault(); stepFwd(); }
  });
  $("bFlip").onclick = () => { bFlip = !bFlip; board.set(bs, { flip: bFlip }); board.lock(false); pushBoard(); };
  // a small library of teaching positions (every one checked with the engine)
  const LIB = {"o":[["Italian Game","r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4","f8c5"],["Ruy Lopez","r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3","f1b5"],["Sicilian Defense","rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2","c7c5"],["French Defense","rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq d6 0 3","d7d5"],["Caro-Kann Defense","rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq d6 0 3","d7d5"],["Queen's Gambit","rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq c3 0 2","c2c4"],["London System","rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3","e2e3"],["Scholar's Mate trap","r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4","g8f6"],["Fried Liver Attack","r1bqkb1r/ppp2Npp/2n5/3np3/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 6","g5f7"],["Scandinavian Defense","rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2","d7d5"],["King's Indian Defense","rnbq1rk1/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP3PPP/R1BQKB1R w KQ - 2 6","e8g8"]],"e":[["King and queen vs king","8/8/8/4k3/8/8/8/3QK3 w - - 0 1",""],["King and rook vs king","8/8/8/4k3/8/8/8/R3K3 w - - 0 1",""],["Two rooks vs king","8/8/8/4k3/8/8/8/R3K2R w - - 0 1",""],["King and pawn: opposition","8/8/4k3/8/8/4K3/4P3/8 w - - 0 1",""],["Lucena position","1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",""],["Philidor position","4k3/8/r7/4PK2/8/8/8/7R b - - 0 1",""],["Back rank mate","6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",""],["Knight fork","r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",""],["Smothered mate (White to mate)","6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1",""]]};
  $("bLib").onchange = () => {
    const v = $("bLib").value; $("bLib").value = ""; if (!v) return;
    const [name, fen, lastMove] = LIB[v[0]][+v.slice(1)];
    bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bs = Chess.fromFEN(fen); bSans = []; ahead = []; bLast = lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : [];
    board.set(bs, { last: lastMove ? [Chess.sq(lastMove.slice(0, 2)), Chess.sq(lastMove.slice(2, 4))] : [] }); board.lock(false);
    $("bNote").value = name; pushBoard();
  };
  // moves from a PGN (or a plain list like "1. e4 e5 2. Nf3"), played from the start; null if a move does not fit
  function loadGame(sans, note, startFen) {
    bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bs = Chess.fromFEN(startFen || START); bSans = []; bLast = []; ahead = sans.slice();
    if (note != null) $("bNote").value = note;
    board.set(bs, { last: [] }); board.lock(false); pushBoard(); toast("Game loaded. Use Forward or the Right arrow to play it move by move.");
  }
  window.rfLoadGame = (text, note) => { const g = fromPGN(text); if (g) loadGame(g.sans, note); return !!g; };
  function fromPGN(text) {
    const clean = (x) => x.replace(/[+#!?]/g, "").replace(/0/g, "O");
    const toks = text.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ").replace(/\$\d+/g, " ")
      .replace(/\d+\.(\.\.)?/g, " ").split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    let st = Chess.fromFEN(START); const sans = [];
    for (const t of toks) {
      const m = Chess.legal(st).find((x) => clean(Chess.san(st, x)) === clean(t));
      if (!m) return null;
      sans.push(Chess.san(st, m)); st = Chess.make(st, m);
    }
    return sans.length ? { st, sans } : null;
  }
  $("bFen").onclick = () => {
    const f = prompt("Paste a position (FEN) or the moves of a game (PGN):", Chess.toFEN(bs)); if (!f || !f.trim()) return;
    if (f.includes("/")) {
      try { const st = Chess.fromFEN(f.trim()); bHist.push({ s: bs, last: bLast, sans: bSans.slice() }); bs = st; bLast = []; bSans = []; ahead = []; board.set(bs, { last: [] }); board.lock(false); pushBoard(); } catch (e) { toast("That position could not be read."); }
      return;
    }
    const g = fromPGN(f); if (!g) { toast("Those moves could not be read."); return; }
    loadGame(g.sans);
  };
  $("bMoves").title = "Click to copy the moves";
  $("bMoves").onclick = () => { const t = $("bMoves").textContent.trim(); if (t && navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast("Moves copied."), () => {}); };
  let noteT = null; $("bNote").oninput = () => { clearTimeout(noteT); noteT = setTimeout(pushBoard, 500); };

  /* ---------- the stage: the board or a shared screen, and drawing on it ---------- */
  let moveWho = "coach", moveColor = "";
  const canMove = () => !!me && (me.role === "coach" || (trying && me.role !== "coach") || ((moveWho === "all" || moveWho === me.uid) && (!moveColor || bs.turn === moveColor)));
  // a student who plays one color sees the board from that side
  const myFlip = () => (me && me.role !== "coach" && moveColor && (moveWho === "all" || moveWho === me.uid) ? moveColor === "b" : bFlip);
  let strokes = [], drawWho = "coach", drawing = false, pen = "#e0614e", showScreen = true, cur = null;
  const cv = $("drawLayer"), cx = cv.getContext("2d");
  function sharer() { if (local.screen) return { self: true }; for (const p of peers.values()) if (p.state.screen) return p; return null; }
  function updateStage() {
    const s = sharer(), v = $("stageScreen");
    $("stageSwap").hidden = !s;
    const onScreen = !!s && showScreen;
    if (onScreen) { const src = s.self ? new MediaStream([local.screen]) : s.stream; if (v.srcObject !== src) v.srcObject = src; }
    v.hidden = !onScreen; $("sharedBoard").style.visibility = onScreen ? "hidden" : "";
    $("stageSwap").textContent = onScreen ? "Show the board" : "Show the shared screen";
    setTimeout(sizeCanvas, 50);
  }
  $("stageSwap").onclick = () => { showScreen = !showScreen; updateStage(); };
  function canDraw() { return me && (me.role === "coach" || drawWho === "all" || drawWho === me.uid); }
  function drawPerm() {
    const ok = canDraw();
    $("drawBtn").hidden = !ok; $("drawColors").hidden = !ok || !drawing; $("drawClear").hidden = !(me && me.role === "coach");
    if (!ok && drawing) setDrawing(false);
    $("drawWhoBox").hidden = !(me && me.role === "coach"); $("moveWhoBox").hidden = !(me && me.role === "coach");
    $("tryBtn").hidden = !(me && me.role !== "coach");
    if (me && me.role === "coach") {
      const opts = [["coach", "Only me"], ["all", "Everyone"], ["none", "No one"], ...[...peers.values()].filter((p) => p.role !== "coach").map((p) => [p.uid || "", "Only " + p.name])].filter((o) => o[0]);
      $("moveWho").innerHTML = opts.filter((o) => o[0] !== "none").map(([v, t]) => '<option value="' + esc(v) + '"' + (v === moveWho ? " selected" : "") + ">" + esc(t) + "</option>").join("");
      $("drawWho").innerHTML = opts.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === drawWho ? " selected" : "") + ">" + esc(t) + "</option>").join("");
    }
    $("moveColor").hidden = moveWho === "coach"; if (me && me.role === "coach") $("moveColor").value = moveColor;
    const mayMove = me && me.role !== "coach" && (moveWho === "all" || moveWho === me.uid);
    $("drawState").textContent = me && me.role !== "coach" ? [mayMove ? (moveColor ? `You play ${moveColor === "w" ? "White" : "Black"} against the coach.` : "The coach lets you move the pieces.") : "", ok ? "The coach lets you draw." : ""].filter(Boolean).join(" ") : "";
  }
  $("moveWho").onchange = $("moveColor").onchange = () => { moveWho = $("moveWho").value; moveColor = $("moveColor").value; send({ t: "move-who", who: moveWho, color: moveColor }); drawPerm(); };
  $("drawWho").onchange = () => { drawWho = $("drawWho").value; send({ t: "draw-who", who: drawWho }); };
  function setDrawing(on) { drawing = on; cv.classList.toggle("on", on); $("drawBtn").classList.toggle("active", on); $("drawBtn").textContent = on ? "Stop drawing" : "Draw"; $("drawColors").hidden = !on; }
  $("drawBtn").onclick = () => setDrawing(!drawing);
  $("drawColors").querySelectorAll("button").forEach((b) => { b.style.background = b.dataset.c; b.onclick = () => { pen = b.dataset.c; $("drawColors").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); }; });
  $("drawClear").onclick = () => { strokes = []; redraw(); send({ t: "draw-clear" }); if (bArrows.length) { bArrows = []; pushBoard(); } };
  function sizeCanvas() { const r = $("stageView").getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); redraw(); }
  function paint(s) {
    if (!s || !s.pts || s.pts.length < 2) return;
    cx.strokeStyle = s.c; cx.lineWidth = Math.max(3, cv.width / 160); cx.lineCap = "round"; cx.lineJoin = "round";
    cx.beginPath(); cx.moveTo(s.pts[0][0] * cv.width, s.pts[0][1] * cv.height);
    for (const p of s.pts.slice(1)) cx.lineTo(p[0] * cv.width, p[1] * cv.height);
    cx.stroke();
  }
  function redraw() { cx.clearRect(0, 0, cv.width, cv.height); strokes.forEach(paint); }
  const ptOf = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  cv.addEventListener("pointerdown", (e) => { if (!drawing || !canDraw()) return; cv.setPointerCapture(e.pointerId); cur = { pts: [ptOf(e)], c: pen }; e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => { if (!cur) return; cur.pts.push(ptOf(e)); if (cur.pts.length > 400) cur.pts.shift(); redraw(); paint(cur); });
  const endStroke = () => { if (!cur) return; if (cur.pts.length > 1) { strokes.push(cur); send({ t: "draw", pts: cur.pts, c: cur.c }); } cur = null; redraw(); };
  cv.addEventListener("pointerup", endStroke); cv.addEventListener("pointercancel", endStroke);
  window.addEventListener("resize", sizeCanvas);

  /* ---------- quizzes ---------- */
  let quiz = null, qAt = 0, qPlayer = null, qTick = null;
  const qLeft = () => (quiz && quiz.open && quiz.deadline ? Math.max(0, quiz.deadline - Date.now()) : null);
  const mmss = (ms) => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  function tickQuiz() {
    const l = qLeft();
    if (l === null) { clearInterval(qTick); qTick = null; return; }
    if (coach) drawScores(); else drawQuizHead();
    if (l <= 0 && !coach && qPlayer) { qPlayer.kill(); qPlayer = null; quizDone(true); }
  }
  function showQuiz(q) {
    quiz = q; if (q && q.left != null) q.deadline = Date.now() + q.left;
    clearInterval(qTick); qTick = q && q.open && q.deadline ? setInterval(tickQuiz, 500) : null;
    const coach = me && me.role === "coach";
    $("qEnd").hidden = !(coach && q && q.open);
    $("qStart").hidden = $("qMine").hidden = !!(coach && q && q.open);
    if (coach) { drawScores(); $("quizBox").hidden = true; return; }
    if (!q) { $("quizBox").hidden = true; return; }
    $("quizBox").hidden = false; $("quizTitle").textContent = q.title;
    const answered = q.mine ? Object.keys(q.mine.answers).map(Number) : [];
    qAt = 0; while (answered.includes(qAt)) qAt++;
    if (!q.open || qAt >= q.items.length) return quizDone();
    startItem();
  }
  function drawQuizHead() { if (!quiz) return; const m = quiz.mine, l = qLeft(); $("quizCount").textContent = `Puzzle ${Math.min(qAt + 1, quiz.items.length)} of ${quiz.items.length}` + (m ? `, score ${m.score}` : "") + (l !== null ? ` \u00b7 ${mmss(l)} left` : ""); $("quizCount").classList.toggle("cl-hurry", l !== null && l < 15000); }
  function startItem() {
    const P = quiz.items[qAt]; drawQuizHead();
    $("quizTask").textContent = P.task; $("quizMsg").textContent = ""; $("quizMsg").className = "pz-msg"; $("quizNext").hidden = true;
    if (qPlayer) qPlayer.kill(); $("quizBoard").innerHTML = "";
    qPlayer = PuzzlePlayer($("quizBoard"), P, {
      progress: (t) => { $("quizMsg").textContent = t; $("quizMsg").className = "pz-msg info"; },
      done: (ok, i) => {
        send({ t: "quiz-answer", quiz: quiz.id, i: qAt, ok });
        $("quizMsg").innerHTML = ok ? "Correct!" : `Not quite. The best move ${i.later ? "there " : ""}was <b>${esc(i.best || "")}</b>.`; $("quizMsg").className = "pz-msg " + (ok ? "good" : "bad");
        if (qAt < quiz.items.length - 1) { $("quizNext").hidden = false; $("quizNext").onclick = () => { qAt++; startItem(); }; }
        else setTimeout(quizDone, 1500);
      },
    });
  }
  function quizDone(timeUp) {
    if (qPlayer) { qPlayer.kill(); qPlayer = null; }
    $("quizBoard").innerHTML = ""; $("quizNext").hidden = true;
    const m = quiz.mine, total = quiz.items.length;
    $("quizTask").textContent = timeUp ? "Time is up." : quiz.open ? "All done. Waiting for the coach to finish the quiz." : "The quiz is over.";
    $("quizMsg").innerHTML = m ? `Your score: <b>${m.score} of ${total}</b>` : "You did not answer this quiz.";
    $("quizMsg").className = "pz-msg good"; $("quizCount").textContent = "";
    if (!quiz.open) setTimeout(() => { if (quiz && !quiz.open) $("quizBox").hidden = true; }, 8000);
  }
  function drawScores() {
    if (!quiz) { $("scoreBoard").innerHTML = ""; return; }
    const rows = Object.values(quiz.scores || {}).sort((a, b) => b.score - a.score);
    const ql = qLeft();
    $("scoreBoard").innerHTML = `<p><b>${esc(quiz.title)}</b> ${quiz.open ? (ql !== null ? `(${mmss(ql)} left)` : "(running)") : "(finished)"}</p>` + (rows.length ? `<table><tr><th>Student</th><th>Score</th><th>Answered</th></tr>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.score} / ${quiz.items.length}</td><td>${r.done} / ${quiz.items.length}</td></tr>`).join("")}</table>` : `<p class="muted">No answers yet.</p>`);
  }
  $("qStart").onclick = async () => {
    try {
      const r = await fetch(`/api/class/puzzles?room=${encodeURIComponent(room)}${auth}&count=${+$("qCount").value || 5}&rating=${+$("qRating").value || 1000}&kind=${$("qKind").value}`).then((x) => x.json());
      if (!r.items) throw new Error(r.error);
      send({ t: "quiz-start", title: `${r.items.length} puzzles around ${+$("qRating").value || 1000}`, items: r.items, secs: +$("qTime").value || 0 });
      toast("Quiz started. Students see it on their screen.");
    } catch (e) { toast("Could not start the quiz."); }
  };
  $("qMine").onclick = () => { answerMode = { fen: Chess.toFEN(bs), s: bs }; $("qHelp").textContent = "Now play the right move on your board. That move becomes the answer."; board.lock(false); };
  function finishQuizFromBoard(m) {
    const a = answerMode; answerMode = null; $("qHelp").textContent = "";
    const side = a.s.turn === "w" ? "White" : "Black", u = Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");
    send({ t: "quiz-start", title: "Find the best move", items: [{ fen: a.fen, task: side + " to move. Find the best move.", answers: [u], line: [u], mate: 0 }], secs: +$("qTime").value || 0 });
    board.set(a.s, { last: [] }); board.lock(false);
    toast("Quiz sent: students must find " + Chess.san(a.s, m) + ".");
  }
  $("qEnd").onclick = () => send({ t: "quiz-end" });

  /* ---------- the coach's lesson panel: the student, the family's notes, the last plan, today's plan ---------- */
  let lessonLoaded = false;
  async function loadLesson() {
    if (lessonLoaded) return; lessonLoaded = true;
    try {
      const r = await fetch(`/api/class/lesson?room=${encodeURIComponent(room)}${auth}`, { credentials: "same-origin" }), j = await r.json();
      if (!r.ok) return;
      const bits = [j.age ? `age ${j.age}` : "", j.level ? esc(j.level) : "", `${j.lessonsDone} lesson${j.lessonsDone === 1 ? "" : "s"} done`, j.puzzleRating ? `puzzles ${j.puzzleRating}` : ""].filter(Boolean).join(", ");
      $("lessonInfo").innerHTML = `<p><b>${esc(j.student || "Student")}</b> <small>${bits}</small></p>` +
        (j.notes ? `<p class="cl-lesson-note"><small>Note from the family</small>${esc(j.notes)}</p>` : "") +
        (j.lastPlan ? `<p class="cl-lesson-note"><small>Last plan${j.lastDate ? " (" + fmtD(j.lastDate) + ")" : ""}</small>${esc(j.lastPlan)}</p>` : "") +
"";
      if (j.lastBoard) {
        let lb = null; try { lb = JSON.parse(j.lastBoard.board); } catch (e) {}
        if (lb && Array.isArray(lb.moves) && lb.moves.length && lb.start) {
          $("lessonInfo").insertAdjacentHTML("beforeend", `<p class="cl-lesson-sub">The board last time (${fmtD(j.lastBoard.date)})</p><p class="cl-small"><button class="link-btn" type="button" id="loadLast">${esc(lb.note || "Load it")}</button> <small>${lb.moves.length} moves, step through with Forward</small></p>`);
          $("loadLast").onclick = () => loadGame(lb.moves, lb.note || "From last time", lb.start);
        }
      }
      if (j.homework && j.homework.length) {
        $("lessonInfo").insertAdjacentHTML("beforeend", '<p class="cl-lesson-sub">Recent homework</p><ul class="cl-games">' + j.homework.map((h) =>
          `<li>${esc(h.title || "Homework")} <small>${h.score || 0} of ${h.total} solved${h.done_at ? "" : ", not finished"}${h.due && !h.done_at ? ", due " + fmtD(h.due) : ""}</small></li>`).join("") + "</ul>");
      }
      if (j.games && j.games.length) {
        $("lessonInfo").insertAdjacentHTML("beforeend", '<p class="cl-lesson-sub">Recent games against members</p><ul class="cl-games">' + j.games.map((g, i) => {
          const res = g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === (g.color === "w") ? "won" : "lost";
          return `<li><button class="link-btn" type="button" data-game="${i}">${esc(g.white)} vs ${esc(g.black)}</button> <small>${res}, ${g.moves.split(" ").length} moves, ${esc(g.tc || "")}</small></li>`;
        }).join("") + "</ul>");
        $("lessonInfo").querySelectorAll("[data-game]").forEach((b) => (b.onclick = () => { const g = j.games[+b.dataset.game]; window.rfLoadGame(g.moves, `${g.white} vs ${g.black}`); }));
      }
      if (j.botGames && j.botGames.length) {
        $("lessonInfo").insertAdjacentHTML("beforeend", '<p class="cl-lesson-sub">Recent games against the bots</p><ul class="cl-games">' + j.botGames.map((g, i) =>
          `<li><button class="link-btn" type="button" data-botgame="${i}">${esc(g.bot)} bot, ${g.color === "w" ? "as White" : "as Black"}</button> <small>${esc(g.result)}, ${g.moves.split(" ").length} moves</small></li>`).join("") + "</ul>");
        $("lessonInfo").querySelectorAll("[data-botgame]").forEach((b) => (b.onclick = () => { const g = j.botGames[+b.dataset.botgame]; window.rfLoadGame(g.moves, `${j.student || "Student"} vs the ${g.bot} bot`); }));
      }
      $("planIn").value = j.plan || ""; $("notesIn").value = j.coachNotes || "";
      $("lessonPanel").hidden = false;
    } catch (e) {}
  }
  $("notesSave").onclick = async () => {
    const btn = $("notesSave"); btn.disabled = true; $("notesMsg").textContent = "Saving...";
    try {
      const r = await fetch(`/api/class/notes?room=${encodeURIComponent(room)}${auth}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ notes: $("notesIn").value }) });
      const j = await r.json().catch(() => ({})); $("notesMsg").textContent = r.ok ? "Saved. Only coaches see these." : j.error || "Could not save.";
    } catch (e) { $("notesMsg").textContent = "Could not save. Check your connection."; }
    btn.disabled = false;
  };
  $("planSave").onclick = async () => {
    const btn = $("planSave"); btn.disabled = true; $("planMsg").textContent = "Saving...";
    try {
      const r = await fetch(`/api/class/plan?room=${encodeURIComponent(room)}${auth}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: $("planIn").value }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "Could not save");
      $("planMsg").textContent = j.plan ? "Saved. The family sees it on their account." : "Plan cleared.";
    } catch (e) { $("planMsg").textContent = e.message; }
    btn.disabled = false;
  };
  // quick lines for the plan: each tap adds one on its own line
  $("planChips").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const t = { "10 puzzles a day": "Solve 10 puzzles a day on the Puzzles page.", "Replay today's board": "Replay the moves from today's board on your account.", "Play 2 bot games": "Play 2 games against a bot and look at where they turned.", "Play a member game": "Play one game against another member on the Play page.", "Finish the homework": "Finish the homework puzzles before the next lesson.", "Review the opening": "Play through today's opening 3 times from memory." }[b.textContent] || b.textContent;
    const p = $("planIn"); if (p.value.includes(t)) return; p.value = (p.value.trim() ? p.value.trim() + "\n" : "") + t; p.focus();
  });
  $("planIn").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $("planSave").click(); });

  /* ---------- class timer ---------- */
  setInterval(() => {
    if (!info) return;
    const [y, mo, d] = info.date.split("-").map(Number), [h, mi] = info.time.split(":").map(Number), guess = Date.UTC(y, mo - 1, d, h, mi);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    const start = guess + (guess - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute)), now = Date.now();
    const mm = (x) => `${Math.floor(x / 60000)}:${String(Math.floor((x % 60000) / 1000)).padStart(2, "0")}`;
    const end = start + info.len * 60000, el = $("roomTimer");
    el.textContent = now < start - 3600000 ? `Starts ${fmtD(info.date)}, ${fmtT(info.time)} CT` : now < start ? `Starts in ${mm(start - now)}` : now < end ? `${mm(end - now)} left` : `Over time by ${Math.ceil((now - end) / 60000)} min`;
    el.classList.toggle("soon", now >= start && end - now <= 5 * 60000); // the last 5 minutes stand out
    el.classList.toggle("over", now >= end);
    // one reminder for the coach of a lesson, 5 minutes before the end
    if (!soonSaid && me && me.role === "coach" && /^bd+$/.test(room) && now >= start && end - now <= 5 * 60000 && end - now > 0) { soonSaid = true; toast("5 minutes left. A good time to write the practice plan in This lesson.", 9000); }
  }, 1000);
  let soonSaid = false;

  /* ---------- go ---------- */
  if (!room) { $("clTitle").textContent = "No class picked"; const j = $("joinBtn"); j.outerHTML = `<a class="btn btn-gold btn-lg" href="account.html">Go to my dashboard</a>`; $("clWhen").textContent = "Open your class from your dashboard when it starts."; document.querySelector(".cl-toggles").hidden = true; document.querySelector(".cl-lobby-side .cl-small").hidden = true; return; }
  // the camera can take a while (or wait on a permission prompt): Join works anyway, and the camera joins the call when it is ready
  const mediaReady = startMedia();
  loadInfo();
  async function waitForCoach() {
    if (info.role === "coach") return true;
    for (;;) {
      const r = await fetch("/api/class/status?room=" + encodeURIComponent(room) + auth).then((x) => x.json()).catch(() => ({}));
      if (r.removed) { $("clMsg").hidden = false; $("clMsg").textContent = "The coach removed you from this class."; return false; }
      if (r.live) return true;
      if (r.error) { $("clMsg").hidden = false; $("clMsg").textContent = r.error; return false; }
      $("clMsg").hidden = false; $("clMsg").innerHTML = "Waiting for the coach to start the class. You will go in by yourself as soon as it starts. <a href=\"puzzles.html\" target=\"_blank\" rel=\"noopener\">Warm up with a puzzle</a> while you wait.";
      $("joinBtn").textContent = "Waiting for the coach...";
      await new Promise((ok) => setTimeout(ok, 4000));
    }
  }
  $("joinBtn").onclick = async () => {
    $("joinBtn").disabled = true;
    if (!(await waitForCoach())) { $("joinBtn").disabled = false; $("joinBtn").textContent = "Join class"; return; }
    await Promise.race([mediaReady, new Promise((r) => setTimeout(r, 5000))]);
    try { const r = await fetch("/api/class/ice?room=" + encodeURIComponent(room)).then((x) => x.json()); if (r.iceServers) iceServers = r.iceServers; } catch (e) {}
    $("lobby").hidden = true; $("room").hidden = false;
    drawBar(); connect(); setTimeout(sizeCanvas, 300);
  };
})();
