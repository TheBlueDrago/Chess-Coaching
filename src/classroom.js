// The online classroom: one Durable Object per class (a booking "b12" or a master class "m3").
// It only relays messages between the people in the class: video call setup (WebRTC, the video itself
// goes person to person), the coach's board, chat, "please unmute" requests and quiz answers.
// The coach is the only one who can move the shared board, ask people to unmute, mute them or run a quiz.

import Chess from "../public/js/engine.js";

const MAX_PEOPLE = 12;

export class ClassRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async fetch(req) {
    const who = JSON.parse(req.headers.get("x-who") || "{}"), st0 = await this.state();
    // like a waiting room: students get in only after the coach has started the class
    if (new URL(req.url).pathname.endsWith("/status")) return Response.json({ live: !!st0.live, removed: !!(st0.removed || {})[who.uid] });
    if (req.headers.get("upgrade") !== "websocket") return new Response("Expected a websocket", { status: 426 });
    if (who.role !== "coach" && (st0.removed || {})[who.uid]) return new Response("The coach removed you from this class.", { status: 403 });
    if (who.role !== "coach" && !st0.live) return new Response("The coach has not started the class yet.", { status: 403 });
    if (who.role === "coach" && !st0.live) {
      st0.live = true; await this.save();
      const rb = /^b(\d+)$/.exec(who.room || ""); // the coach started it again: families see it as open
      if (rb && st0.endedOnce) { try { await this.env.DB.prepare("UPDATE bookings SET class_ended = NULL WHERE id = ?").bind(+rb[1]).run(); } catch (e) {} }
    }
    if (this.ctx.getWebSockets().length >= MAX_PEOPLE) return new Response("This class is full.", { status: 403 });
    // one connection per person: a second tab replaces the first
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment() || {}; if (a.uid === who.uid) { try { ws.close(4000, "Opened in another tab"); } catch (e) {} } }
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    const me = { id: crypto.randomUUID().slice(0, 8), uid: who.uid, name: who.name, role: who.role, room: who.room, booking: who.booking || null, mic: false, cam: false, hand: false, cohost: false, group: 0 };
    const st = await this.state();
    if (st.breakout && st.breakout.open && st.breakout.rooms[who.uid]) me.group = st.breakout.rooms[who.uid];
    if (st.cohosts && st.cohosts[who.uid]) me.cohost = true;
    if (who.role !== "coach" && who.uid && !(st.seen || {})[who.uid]) { st.seen = { ...(st.seen || {}), [who.uid]: String(who.name || "Student").slice(0, 60) }; await this.save(); } // who came, for the coach
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(me);
    server.send(JSON.stringify({ t: "welcome", you: me, peers: this.people().filter((p) => p.id !== me.id), board: st.board, drawWho: st.drawWho || "coach", moveWho: st.moveWho || "coach", moveColor: st.moveColor || "", namesLocked: !!st.namesLocked, breakout: st.breakout && st.breakout.open ? { open: true, count: st.breakout.count } : null, strokes: (st.strokes || []).slice(-300), quiz: this.quizFor(st.quiz, me), chat: st.chat.slice(-50) }));
    this.broadcast({ t: "join", peer: me }, me.id);
    return new Response(null, { status: 101, webSocket: client });
  }

  async state() {
    if (!this.st) this.st = (await this.ctx.storage.get("st")) || { board: null, quiz: null, chat: [] };
    return this.st;
  }
  async save() { await this.ctx.storage.put("st", this.st); }
  people() { return this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment()).filter(Boolean); }
  socketOf(id) { return this.ctx.getWebSockets().find((ws) => (ws.deserializeAttachment() || {}).id === id); }
  send(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch (e) {} }
  broadcast(msg, except) { for (const ws of this.ctx.getWebSockets()) if ((ws.deserializeAttachment() || {}).id !== except) this.send(ws, msg); }
  toCoach(msg) { for (const ws of this.ctx.getWebSockets()) if ((ws.deserializeAttachment() || {}).role === "coach") this.send(ws, msg); }
  // students see the puzzles and their own answers; the coach sees everyone's score
  async endQuiz(st, room) {
    const q = st.quiz; q.open = false; q.endsAt = 0; await this.save();
    // keep the scores with each student's account
    try {
      for (const [uid, sc] of Object.entries(q.scores)) {
        await this.env.DB.prepare("INSERT INTO quiz_results (user_id, room, title, score, total, at) VALUES (?, ?, ?, ?, ?, ?)").bind(+uid, room || st.room || "", q.title, sc.score, q.items.length, new Date().toISOString()).run();
      }
    } catch (e) {}
    for (const w of this.ctx.getWebSockets()) { const a = w.deserializeAttachment(); if (a) this.send(w, { t: "quiz", quiz: this.quizFor(q, a), timeUp: true }); }
  }
  async alarm() { // a timed quiz ran out
    const st = await this.state();
    if (st.quiz && st.quiz.open && st.quiz.endsAt && Date.now() >= st.quiz.endsAt) await this.endQuiz(st, st.room);
  }
  quizFor(q, me) {
    if (!q) return null;
    const base = { id: q.id, title: q.title, items: q.items, open: q.open, secs: q.secs || 0, left: q.endsAt ? Math.max(0, q.endsAt - Date.now()) : null };
    if (me.role === "coach") return { ...base, scores: q.scores };
    return { ...base, mine: q.scores[me.uid] || null };
  }

  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (typeof raw === "string" && raw.length > 60000) return;
    const me = ws.deserializeAttachment(); if (!me) return;
    const coach = me.role === "coach", st = await this.state(), host = coach || !!me.cohost;
    switch (m.t) {
      case "signal": { // WebRTC offer / answer / ice candidate, to one person
        const to = this.socketOf(String(m.to)); if (to) this.send(to, { t: "signal", from: me.id, data: m.data });
        break;
      }
      case "state": { // my mic / camera / raised hand
        me.mic = !!m.mic; me.cam = !!m.cam; me.hand = !!m.hand; me.screen = !!m.screen; ws.serializeAttachment(me);
        this.broadcast({ t: "state", id: me.id, mic: me.mic, cam: me.cam, hand: me.hand, screen: me.screen }, me.id);
        break;
      }
      case "chat": {
        const text = String(m.text || "").trim().slice(0, 500); if (!text) break;
        const line = { from: me.name, role: me.role, text, at: Date.now(), group: me.group || 0 };
        st.chat.push(line); if (st.chat.length > 200) st.chat = st.chat.slice(-200); await this.save();
        for (const w of this.ctx.getWebSockets()) { const a = w.deserializeAttachment() || {}; if ((a.group || 0) === line.group || a.role === "coach") this.send(w, { t: "chat", line }); }
        break;
      }
      case "react": this.broadcast({ t: "react", id: me.id, emoji: "" + (m.kind === "clap" ? "clap" : m.kind === "thumbs" ? "thumbs" : "star") }); break;
      // ----- coach only -----
      case "board": {
        if (!coach) break;
        st.board = { fen: String(m.fen || "").slice(0, 120), last: Array.isArray(m.last) ? m.last.slice(0, 2) : [], flip: !!m.flip, arrows: (Array.isArray(m.arrows) ? m.arrows : []).filter((a) => Array.isArray(a) && a.length === 2 && /^[a-h][1-8]$/.test(a[0]) && /^[a-h][1-8]$/.test(a[1])).slice(0, 16).map((a) => [a[0], a[1]]), note: String(m.note || "").slice(0, 200), by: null, moves: (Array.isArray(m.moves) ? m.moves : []).slice(-300).map((x) => String(x).slice(0, 10)) };
        if (!st.board.moves.length) st.boardStart = st.board.fen;
        await this.save();
        this.broadcast({ t: "board", board: st.board }, me.id);
        break;
      }
      case "ask": { // ask someone to unmute or turn on their camera (they decide)
        if (!host) break;
        const to = this.socketOf(String(m.to)); if (to) this.send(to, { t: "ask", what: m.what === "cam" ? "cam" : "mic", from: me.name });
        break;
      }
      case "mute": { // the coach can mute someone (not unmute them)
        if (!host) break;
        const targets = m.to === "all" ? this.ctx.getWebSockets().filter((w) => (w.deserializeAttachment() || {}).role !== "coach") : [this.socketOf(String(m.to))].filter(Boolean);
        for (const w of targets) this.send(w, { t: "muted", by: me.name });
        break;
      }
      case "draw": { // a pen stroke on the board or the shared screen
        const who = st.drawWho || "coach";
        if (!(host || who === "all" || who === me.uid)) break;
        const pts = (Array.isArray(m.pts) ? m.pts : []).slice(0, 400).map((p) => [Math.max(0, Math.min(1, +p[0] || 0)), Math.max(0, Math.min(1, +p[1] || 0))]);
        if (pts.length < 2) break;
        const stroke = { pts, c: /^#[0-9a-f]{6}$/i.test(m.c) ? m.c : "#e0614e" };
        st.strokes = (st.strokes || []).concat([stroke]).slice(-300); await this.save();
        this.broadcast({ t: "draw", stroke }, me.id);
        break;
      }
      case "draw-clear": {
        if (!host) break;
        st.strokes = []; await this.save(); this.broadcast({ t: "draw-clear" });
        break;
      }
      case "bmove": { // a student moves on the shared board, when the coach allows it; the server checks the move
        const who = st.moveWho || "coach";
        if (!(coach || who === "all" || who === me.uid)) break;
        if (!st.board || !st.board.fen) st.board = { fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", last: [], flip: false, arrows: [], note: "" };
        let s; try { s = Chess.fromFEN(st.board.fen); } catch (e) { break; }
        if (!coach && st.moveColor && s.turn !== st.moveColor) { this.send(ws, { t: "board", board: st.board }); break; }
        const u = String(m.uci || ""), mv = Chess.legal(s).find((x) => Chess.name(x.from) + Chess.name(x.to) + (x.promo ? x.promo.toLowerCase() : "") === u);
        if (!mv) { this.send(ws, { t: "board", board: st.board }); break; }
        st.board = { ...st.board, fen: Chess.toFEN(Chess.make(s, mv)), last: [u.slice(0, 2), u.slice(2, 4)], arrows: [], by: me.name, moves: (st.board.moves || []).concat([Chess.san(s, mv)]).slice(-300) };
        await this.save();
        this.broadcast({ t: "board", board: st.board });
        break;
      }
      case "move-who": { // the coach decides who can move pieces on the shared board
        if (!coach) break;
        st.moveWho = String(m.who || "coach").slice(0, 40); st.moveColor = ["w", "b"].includes(m.color) ? m.color : ""; await this.save();
        this.broadcast({ t: "move-who", who: st.moveWho, color: st.moveColor });
        break;
      }
      case "draw-who": { // the coach decides: only the coach, everyone, no one, or one student
        if (!coach) break;
        st.drawWho = String(m.who || "coach").slice(0, 40); await this.save();
        this.broadcast({ t: "draw-who", who: st.drawWho });
        break;
      }
      case "rename": { // change the name the class sees; the coach can rename anyone and can stop students renaming
        const name = String(m.name || "").replace(/\s+/g, " ").trim().slice(0, 40); if (!name) break;
        let target = ws, who = me;
        if (m.to && host) { target = this.socketOf(String(m.to)); if (!target) break; who = target.deserializeAttachment(); if (who.role === "coach" && !coach) break; }
        else if (!coach && st.namesLocked) { this.send(ws, { t: "names", locked: true, refused: true, name: me.name }); break; }
        who.name = name; target.serializeAttachment(who);
        this.broadcast({ t: "rename", id: who.id, name });
        break;
      }
      case "names": { // the coach turns name changes on or off for students
        if (!coach) break;
        st.namesLocked = !!m.locked; await this.save();
        this.broadcast({ t: "names", locked: st.namesLocked });
        break;
      }
      case "cohost": { // the coach makes someone a co-host (or takes it back)
        if (!coach) break;
        const to = this.socketOf(String(m.to)); if (!to) break;
        const a = to.deserializeAttachment(); if (a.role === "coach") break;
        a.cohost = !!m.on; to.serializeAttachment(a);
        st.cohosts = st.cohosts || {}; if (a.cohost) st.cohosts[a.uid] = true; else delete st.cohosts[a.uid]; await this.save();
        this.broadcast({ t: "cohost", id: a.id, on: a.cohost });
        break;
      }
      case "breakout": { // open breakout rooms: split the students into rooms (or move one person)
        if (!coach) break;
        const people = this.ctx.getWebSockets().map((w) => [w, w.deserializeAttachment()]).filter(([, a]) => a && a.role !== "coach");
        st.breakout = st.breakout && st.breakout.open ? st.breakout : { open: true, count: 0, rooms: {} };
        if (m.move) { // move one person: room 0 is the main room
          const pair = people.find(([, a]) => a.id === String(m.move)); if (!pair) break;
          const g = Math.max(0, Math.min(st.breakout.count, +m.group || 0)); pair[1].group = g; pair[0].serializeAttachment(pair[1]); st.breakout.rooms[pair[1].uid] = g;
        } else {
          const count = Math.max(1, Math.min(10, +m.count || 2)); st.breakout = { open: true, count, rooms: {} };
          people.sort(() => Math.random() - 0.5).forEach(([w, a], i) => { a.group = (i % count) + 1; w.serializeAttachment(a); st.breakout.rooms[a.uid] = a.group; });
        }
        await this.save();
        this.sendGroups(st);
        break;
      }
      case "visit": { // the coach goes into a breakout room (0 = main room)
        if (!coach) break;
        me.group = Math.max(0, Math.min(st.breakout && st.breakout.open ? st.breakout.count : 0, +m.group || 0)); ws.serializeAttachment(me);
        this.sendGroups(st);
        break;
      }
      case "breakout-close": { // everyone back to the main room
        if (!coach) break;
        st.breakout = { open: false, count: 0, rooms: {} }; await this.save();
        for (const w of this.ctx.getWebSockets()) { const a = w.deserializeAttachment(); if (a) { a.group = 0; w.serializeAttachment(a); } }
        this.sendGroups(st);
        break;
      }
      case "help": { // a student in a breakout room asks the coach to come
        this.toCoach({ t: "help", id: me.id, name: me.name, group: me.group || 0 });
        break;
      }
      case "camoff": { // the coach can turn off someone's video
        if (!host) break;
        const to = this.socketOf(String(m.to)); if (to) this.send(to, { t: "camoff", by: me.name });
        break;
      }
      case "remove": { // the coach removes someone; they can't come back to this class
        if (!host) break;
        const to = this.socketOf(String(m.to)); if (!to) break;
        const a = to.deserializeAttachment() || {};
        if (a.role === "coach") break; // nobody removes the coach
        st.removed = st.removed || {}; st.removed[a.uid] = true; await this.save();
        this.send(to, { t: "removed" }); try { to.close(4003, "Removed by the coach"); } catch (e) {}
        this.broadcast({ t: "leave", id: a.id }, a.id);
        break;
      }
      case "lower": { if (!host) break; const to = this.socketOf(String(m.to)); if (to) this.send(to, { t: "lower" }); break; }
      case "quiz-start": {
        if (!coach) break;
        const items = (Array.isArray(m.items) ? m.items : []).slice(0, 20).map((x) => ({ fen: String(x.fen || "").slice(0, 120), task: String(x.task || "").slice(0, 120), line: (x.line || []).slice(0, 12).map(String), answers: (x.answers || []).slice(0, 10).map(String), mate: +x.mate || 0 }));
        if (!items.length) break;
        const secs = Math.max(0, Math.min(3600, Math.round(+m.secs || 0)));
        st.quiz = { id: Date.now(), title: String(m.title || "Quiz").slice(0, 80), items, open: true, scores: {}, secs, endsAt: secs ? Date.now() + secs * 1000 : 0 };
        st.room = me.room;
        await this.save();
        if (secs) await this.ctx.storage.setAlarm(st.quiz.endsAt + 500); // the quiz ends by itself when time is up
        for (const w of this.ctx.getWebSockets()) { const a = w.deserializeAttachment(); if (a) this.send(w, { t: "quiz", quiz: this.quizFor(st.quiz, a) }); }
        break;
      }
      case "quiz-answer": {
        const q = st.quiz; if (!q || !q.open || coach || +m.quiz !== q.id) break;
        if (q.endsAt && Date.now() > q.endsAt + 3000) break; // time is up
        const i = +m.i; if (!(i >= 0 && i < q.items.length)) break;
        const sc = q.scores[me.uid] || (q.scores[me.uid] = { name: me.name, answers: {}, score: 0, done: 0 });
        if (i in sc.answers) break; // one answer per puzzle: no retrying
        sc.answers[i] = !!m.ok; sc.done++; if (m.ok) sc.score++;
        await this.save();
        this.send(ws, { t: "quiz-mine", mine: sc });
        this.toCoach({ t: "quiz-scores", scores: q.scores });
        break;
      }
      case "quiz-end": {
        if (!coach || !st.quiz || !st.quiz.open) break;
        await this.endQuiz(st, me.room);
        break;
      }
      case "end": { // coach ends the class for everyone
        if (!coach) break;
        st.live = false; await this.save(); // students wait again until the coach starts it again
        // keep the moves from the shared board with the lesson, so the student can look at them later
        const bm = /^b(\d+)$/.exec(me.room || st.room || "");
        const mm = /^m(\d+)$/.exec(me.room || st.room || "");
        if (mm) { try { await this.env.DB.prepare("UPDATE master_classes SET came = ? WHERE id = ?").bind(Object.values(st.seen || {}).join(", ").slice(0, 2000), +mm[1]).run(); } catch (e) {} }
        if (bm) { st.endedOnce = true; await this.save(); try { await this.env.DB.prepare("UPDATE bookings SET class_ended = ? WHERE id = ?").bind(new Date().toISOString(), +bm[1]).run(); } catch (e) {} }
        if (bm && st.board && (st.board.moves || []).length) {
          try { await this.env.DB.prepare("UPDATE bookings SET board = ? WHERE id = ?").bind(JSON.stringify({ moves: st.board.moves.slice(-300), fen: st.board.fen, start: this.lineStart(st), note: String(st.board.note || "").slice(0, 200) }), +bm[1]).run(); } catch (e) {}
        }
        this.broadcast({ t: "ended" }, me.id);
        for (const w of this.ctx.getWebSockets()) if (w !== ws) { try { w.close(4001, "Class ended"); } catch (e) {} }
        break;
      }
    }
  }

  lineStart(st) { // the start of the board's move list, if replaying the moves from it really reaches the board
    try {
      let s = Chess.fromFEN(st.boardStart || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
      for (const san of st.board.moves) { const mv = Chess.legal(s).find((x) => Chess.san(s, x) === san); if (!mv) return ""; s = Chess.make(s, mv); }
      return Chess.toFEN(s).split(" ").slice(0, 4).join(" ") === String(st.board.fen).split(" ").slice(0, 4).join(" ") ? Chess.toFEN(Chess.fromFEN(st.boardStart || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")) : "";
    } catch (e) { return ""; }
  }

  sendGroups(st) {
    const groups = {}; for (const a of this.people()) groups[a.id] = a.group || 0;
    this.broadcast({ t: "groups", groups, open: !!(st.breakout && st.breakout.open), count: st.breakout ? st.breakout.count : 0 });
  }
  async webSocketClose(ws) { const me = ws.deserializeAttachment(); if (me) this.broadcast({ t: "leave", id: me.id }, me.id); }
  async webSocketError(ws) { const me = ws.deserializeAttachment(); if (me) this.broadcast({ t: "leave", id: me.id }, me.id); }
}
