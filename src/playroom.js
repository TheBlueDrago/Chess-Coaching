// Members vs members. PlayLobby (one instance, "main") holds the open games people are waiting in;
// PlayMatch (one per game) runs a live game: the server checks every move with the same chess engine
// the site uses, keeps the clocks, and saves the result and the rating change to D1.
// There is no free chat (students are kids): only a few friendly preset messages.
import Chess from "../public/js/engine.js";

export const TIME_CONTROLS = { "3+2": [3, 2], "5+0": [5, 0], "10+0": [10, 0], "15+10": [15, 10], "30+0": [30, 0] };
export const SAYINGS = ["Good luck!", "Have fun!", "Nice move!", "Oops!", "Good game!", "Thanks for the game!"];
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FIRST_MOVE_MS = 60 * 1000; // a game is aborted if the first moves are not played in time
const GONE_CLAIM_MS = 60 * 1000; // the other player left: claim the win after this long
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");
const send = (ws, m) => { try { ws.send(JSON.stringify(m)); } catch (e) {} };
const uciOf = (m) => Chess.name(m.from) + Chess.name(m.to) + (m.promo ? m.promo.toLowerCase() : "");

export async function createMatch(env, white, black, tc, priv) {
  const id = newId();
  const r = await env.MATCHES.get(env.MATCHES.idFromName(id)).fetch("https://match/init", { method: "POST", body: JSON.stringify({ id, white, black, tc, priv: !!priv }) });
  if (!r.ok) throw new Error("Could not start the game");
  return id;
}

export class PlayLobby {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  open() { return this.ctx.getWebSockets().filter((ws) => { const a = ws.deserializeAttachment(); return a && !a.dead; }); }
  async fetch(req) {
    if (req.headers.get("upgrade") !== "websocket") return new Response("Expected a websocket", { status: 426 });
    const who = JSON.parse(req.headers.get("x-who") || "{}");
    for (const ws of this.open()) { const a = ws.deserializeAttachment(); if (a.uid === who.uid) { ws.serializeAttachment({ ...a, dead: true, seek: null }); try { ws.close(4000, "Opened in another tab"); } catch (e) {} } }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ uid: who.uid, name: who.name, rating: who.rating, seek: null, at: 0, sid: newId(), ch: null });
    this.push();
    return new Response(null, { status: 101, webSocket: client });
  }
  push() {
    const all = this.open(), seeks = all.map((ws) => ws.deserializeAttachment()).filter((a) => a.seek)
      .sort((x, y) => x.seek.at - y.seek.at);
    for (const ws of all) {
      const me = ws.deserializeAttachment();
      const people = all.map((w) => w.deserializeAttachment()).filter((a) => a.uid !== me.uid);
      send(ws, { t: "lobby", online: new Set(all.map((w) => w.deserializeAttachment().uid)).size, mine: me.seek ? me.seek.tc : null, challenging: me.ch ? me.ch.to : null,
        people: people.map((a) => ({ sid: a.sid, name: a.name, rating: a.rating })),
        seeks: seeks.filter((a) => a.uid !== me.uid).map((a) => ({ id: a.seek.id, name: a.name, rating: a.rating, tc: a.seek.tc })) });
    }
  }
  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    const me = ws.deserializeAttachment(); if (!me || me.dead) return;
    if (m.t === "seek" && TIME_CONTROLS[m.tc]) { ws.serializeAttachment({ ...me, seek: { id: newId(), tc: m.tc, at: Date.now() } }); return this.push(); }
    if (m.t === "cancel") { ws.serializeAttachment({ ...me, seek: null }); return this.push(); }
    const bySid = (sid) => this.open().find((w) => w.deserializeAttachment().sid === sid);
    if (m.t === "challenge" && TIME_CONTROLS[m.tc]) { // ask one member who is here now
      const to = bySid(m.to); if (!to) return send(ws, { t: "error", error: "That member just left." });
      const no = (to.deserializeAttachment().saidNo || {})[me.uid]; // no asking again right after a no thanks
      if (no && Date.now() - no < 60000) return send(ws, { t: "error", error: "They just said no thanks. Try again in a minute, or find an open game." });
      if (me.ch) { const old = bySid(me.ch.to); if (old) send(old, { t: "withdrawn", cid: me.ch.id }); }
      const ch = { id: newId(), to: m.to, tc: m.tc }; ws.serializeAttachment({ ...me, ch });
      send(to, { t: "challenged", cid: ch.id, name: me.name, rating: me.rating, tc: m.tc });
      return this.push();
    }
    if (m.t === "unchallenge" && me.ch) { const to = bySid(me.ch.to); if (to) send(to, { t: "withdrawn", cid: me.ch.id }); ws.serializeAttachment({ ...me, ch: null }); return this.push(); }
    if (m.t === "answer") { // yes or no to a challenge
      const from = this.open().find((w) => { const a = w.deserializeAttachment(); return a.ch && a.ch.id === m.cid && a.ch.to === me.sid; });
      if (!from) return send(ws, { t: "error", error: "That challenge was taken back." });
      const them = from.deserializeAttachment(); from.serializeAttachment({ ...them, ch: null });
      if (!m.yes) { ws.serializeAttachment({ ...me, saidNo: { ...(me.saidNo || {}), [them.uid]: Date.now() } }); send(from, { t: "declined", name: me.name }); return this.push(); }
      ws.serializeAttachment({ ...me, seek: null }); from.serializeAttachment({ ...them, ch: null, seek: null });
      const a = { uid: them.uid, name: them.name, rating: them.rating }, b = { uid: me.uid, name: me.name, rating: me.rating };
      const [white, black] = Math.random() < 0.5 ? [a, b] : [b, a];
      try { const game = await createMatch(this.env, white, black, them.ch.tc, false); send(from, { t: "start", game }); send(ws, { t: "start", game }); }
      catch (e) { send(ws, { t: "error", error: "The game could not start. Please try again." }); }
      return this.push();
    }
    if (m.t === "accept") {
      const other = this.open().find((w) => { const a = w.deserializeAttachment(); return a.seek && a.seek.id === m.id; });
      if (!other) return send(ws, { t: "error", error: "That game was just taken. Pick another one." });
      const them = other.deserializeAttachment();
      if (them.uid === me.uid) return;
      other.serializeAttachment({ ...them, seek: null }); ws.serializeAttachment({ ...me, seek: null });
      const a = { uid: them.uid, name: them.name, rating: them.rating }, b = { uid: me.uid, name: me.name, rating: me.rating };
      const [white, black] = Math.random() < 0.5 ? [a, b] : [b, a];
      try {
        const game = await createMatch(this.env, white, black, them.seek.tc, false);
        send(other, { t: "start", game }); send(ws, { t: "start", game });
      } catch (e) { send(ws, { t: "error", error: "The game could not start. Please try again." }); }
      return this.push();
    }
  }
  async webSocketClose(ws) {
    try { ws.close(); } catch (e) {}
    const a = ws.deserializeAttachment(); if (!a) return;
    if (a.ch) { const to = this.open().find((w) => w.deserializeAttachment().sid === a.ch.to); if (to) send(to, { t: "withdrawn", cid: a.ch.id }); }
    ws.serializeAttachment({ ...a, dead: true, seek: null, ch: null }); this.push();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

export class PlayMatch {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async state() { if (this.st === undefined) this.st = (await this.ctx.storage.get("st")) || null; return this.st; }
  async save() { await this.ctx.storage.put("st", this.st); }
  sockets() { return this.ctx.getWebSockets().filter((ws) => { const a = ws.deserializeAttachment(); return a && !a.dead; }); }

  async fetch(req) {
    const url = new URL(req.url), st = await this.state();
    if (url.pathname === "/init") {
      if (st) return new Response("exists", { status: 409 });
      const b = await req.json(), [min, inc] = TIME_CONTROLS[b.tc] || TIME_CONTROLS["10+0"];
      this.st = { id: b.id, tc: b.tc, base: min * 60000, inc: inc * 1000, white: b.white || null, black: b.black || null, priv: b.priv,
        fen: START, moves: [], sans: [], hist: [], clock: { w: min * 60000, b: min * 60000 }, turnAt: Date.now(), created: Date.now(),
        status: b.white && b.black ? "live" : "waiting", result: null, reason: null, draw: null, rematch: {}, next: null, gone: {}, change: null };
      if (this.st.status === "live") { await this.ctx.storage.setAlarm(Date.now() + FIRST_MOVE_MS); await this.listLive(); }
      await this.save();
      return Response.json({ ok: true });
    }
    if (!st) return new Response("This game does not exist.", { status: 404 });
    if (url.pathname.endsWith("/info")) return Response.json({ status: st.status, white: st.white && st.white.name, black: st.black && st.black.name, tc: st.tc });
    if (req.headers.get("upgrade") !== "websocket") return new Response("Expected a websocket", { status: 426 });
    const who = JSON.parse(req.headers.get("x-who") || "{}");
    let color = st.white && st.white.uid === who.uid ? "w" : st.black && st.black.uid === who.uid ? "b" : null;
    if (!color && who.coach && url.searchParams.get("watch")) color = "s"; // a coach watching: sees the game, cannot move or send messages
    if (!color && st.status === "waiting") { // a friend opening the invite link takes the empty seat
      color = st.white ? "b" : "w";
      st[color === "w" ? "white" : "black"] = { uid: who.uid, name: who.name, rating: who.rating };
      st.status = "live"; st.turnAt = Date.now();
      await this.ctx.storage.setAlarm(Date.now() + FIRST_MOVE_MS); await this.listLive();
    }
    if (!color) return new Response("This game is between two other players.", { status: 403 });
    if (color !== "s") for (const ws of this.sockets()) { const a = ws.deserializeAttachment(); if (a.color === color) { ws.serializeAttachment({ ...a, dead: true }); try { ws.close(4000, "Opened in another tab"); } catch (e) {} } }
    if (color !== "s") { delete st.gone[color]; await this.save(); }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ color, said: 0 });
    this.pushAll();
    return new Response(null, { status: 101, webSocket: client });
  }

  view(color) {
    const st = this.st, here = new Set(this.sockets().map((w) => w.deserializeAttachment().color)), opp = color === "w" ? "b" : "w";
    const pub = (p) => p && { name: p.name, rating: p.rating };
    return { t: "state", you: color, id: st.id, tc: st.tc, white: pub(st.white), black: pub(st.black), fen: st.fen, moves: st.moves, sans: st.sans,
      clock: st.clock, turnAt: st.turnAt, now: Date.now(), clockOn: st.moves.length >= 2, status: st.status, result: st.result, reason: st.reason,
      draw: st.draw, rematch: st.rematch, next: st.next, oppHere: here.has(opp), canClaim: !!(st.gone[opp] && Date.now() - st.gone[opp] >= GONE_CLAIM_MS),
      goneSince: st.gone[opp] || null, watching: this.sockets().filter((w) => w.deserializeAttachment().color === "s").length, change: st.change, firstBy: st.moves.length < 2 ? st.turnAt + FIRST_MOVE_MS : null };
  }
  async listLive() { const st = this.st; try { await this.env.DB.prepare("INSERT OR REPLACE INTO live_games (id, white_name, black_name, tc, started_at, white_id, black_id) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(st.id, st.white.name, st.black.name, st.tc, new Date().toISOString(), st.white.uid, st.black.uid).run(); } catch (e) {} }
  pushAll() { for (const ws of this.sockets()) send(ws, this.view(ws.deserializeAttachment().color)); }

  async end(result, reason) {
    const st = this.st; if (st.status === "over") return;
    st.status = "over"; st.result = result; st.reason = reason; st.draw = null;
    await this.ctx.storage.deleteAlarm();
    try { await this.env.DB.prepare("DELETE FROM live_games WHERE id = ?").bind(st.id).run(); } catch (e) {}
    if (result !== "aborted") {
      try {
        const db = this.env.DB, w = await db.prepare("SELECT pvp_rating FROM users WHERE id = ?").bind(st.white.uid).first(), b = await db.prepare("SELECT pvp_rating FROM users WHERE id = ?").bind(st.black.uid).first();
        const rw = (w && w.pvp_rating) || 800, rb = (b && b.pvp_rating) || 800, score = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
        const exp = 1 / (1 + Math.pow(10, (rb - rw) / 400)), dw = Math.round(32 * (score - exp));
        st.change = { w: dw, b: -dw };
        await db.batch([
          db.prepare("UPDATE users SET pvp_rating = ? WHERE id = ?").bind(Math.max(100, rw + dw), st.white.uid),
          db.prepare("UPDATE users SET pvp_rating = ? WHERE id = ?").bind(Math.max(100, rb - dw), st.black.uid),
          db.prepare("INSERT INTO games (id, white_id, black_id, white_name, black_name, tc, result, reason, moves, white_change, black_change, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(st.id, st.white.uid, st.black.uid, st.white.name, st.black.name, st.tc, result, reason, st.sans.join(" "), dw, -dw, new Date().toISOString()),
        ]);
      } catch (e) { st.change = null; }
    }
    await this.save(); this.pushAll();
  }
  onlyKing(color) { return this.st.fen.split(" ")[0].split("").filter((c) => /[a-z]/i.test(c) && (color === "w" ? c === c.toUpperCase() : c === c.toLowerCase())).length === 1; }
  remaining(color) { const st = this.st; return st.clock[color] - (st.moves.length >= 2 && st.fen.split(" ")[1] === color ? Date.now() - st.turnAt : 0); }
  async flag(color) { const opp = color === "w" ? "b" : "w"; return this.end(this.onlyKing(opp) ? "1/2-1/2" : opp === "w" ? "1-0" : "0-1", "time"); }

  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    const me = ws.deserializeAttachment(); if (!me || me.dead) return;
    if (me.color === "s") return; // watchers only watch
    const st = await this.state(), c = me.color, opp = c === "w" ? "b" : "w", win = c === "w" ? "1-0" : "0-1", lose = c === "w" ? "0-1" : "1-0";
    if (m.t === "say") { if (Date.now() - me.said < 2000 || !SAYINGS[m.i]) return; ws.serializeAttachment({ ...me, said: Date.now() }); for (const w of this.sockets()) send(w, { t: "say", from: c, i: m.i }); return; }
    if (m.t === "rematch" && st.status === "over" && st.result !== "aborted" && !st.next) {
      st.rematch[c] = true;
      if (st.rematch.w && st.rematch.b) { try { st.next = await createMatch(this.env, st.black, st.white, st.tc, false); } catch (e) {} }
      await this.save(); return this.pushAll();
    }
    if (st.status !== "live") return;
    if (m.t === "move") {
      const s = Chess.fromFEN(st.fen);
      if (s.turn !== c || m.ply !== st.moves.length) return send(ws, this.view(c));
      if (st.moves.length >= 2 && this.remaining(c) <= 0) return this.flag(c);
      const mv = Chess.legal(s).find((x) => uciOf(x) === m.uci);
      if (!mv) return send(ws, this.view(c));
      if (st.moves.length >= 2) st.clock[c] = this.remaining(c) + st.inc;
      st.hist.push(Chess.posKey(s)); st.sans.push(Chess.san(s, mv)); st.moves.push(m.uci);
      const n = Chess.make(s, mv); st.fen = Chess.toFEN(n); st.turnAt = Date.now(); st.draw = null;
      const over = Chess.status(n, st.hist);
      if (over) return this.end(over.kind === "checkmate" ? (over.winner === "w" ? "1-0" : "0-1") : "1/2-1/2", over.kind);
      await this.ctx.storage.setAlarm(st.moves.length < 2 ? st.turnAt + FIRST_MOVE_MS : st.turnAt + st.clock[n.turn] + 50);
      await this.save(); return this.pushAll();
    }
    if (m.t === "resign") return st.moves.length < 2 ? this.end("aborted", "abort") : this.end(lose, "resign");
    if (m.t === "abort" && st.moves.length < 2) return this.end("aborted", "abort");
    if (m.t === "draw") {
      if (st.draw === opp) return this.end("1/2-1/2", "agreed");
      if (st.moves.length < 2) return;
      st.draw = c; await this.save(); return this.pushAll();
    }
    if (m.t === "decline" && st.draw === opp) { st.draw = null; await this.save(); return this.pushAll(); }
    if (m.t === "claim" && st.gone[opp] && Date.now() - st.gone[opp] >= GONE_CLAIM_MS) return this.end(win, "left");
  }
  async alarm() {
    const st = await this.state(); if (!st || st.status !== "live") return;
    if (st.moves.length < 2) { if (Date.now() >= st.turnAt + FIRST_MOVE_MS - 100) return this.end("aborted", "nomove"); return; }
    const turn = st.fen.split(" ")[1];
    if (this.remaining(turn) <= 0) return this.flag(turn);
    await this.ctx.storage.setAlarm(Date.now() + this.remaining(turn) + 50);
  }
  async webSocketClose(ws) {
    try { ws.close(); } catch (e) {}
    const a = ws.deserializeAttachment(); if (!a || a.dead) return;
    ws.serializeAttachment({ ...a, dead: true });
    const st = await this.state();
    if (st && a.color !== "s" && st.status === "live" && !this.sockets().some((w) => w.deserializeAttachment().color === a.color)) { st.gone[a.color] = Date.now(); await this.save(); }
    this.pushAll();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}
