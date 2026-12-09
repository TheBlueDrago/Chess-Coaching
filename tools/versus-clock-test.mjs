// The member game's clock rules, run directly on PlayMatch with a fake clock and fake storage (no server needed):
// a game with no first move is called off, running out of time loses, running out of time against a lone king
// is a draw, the increment is added, and a move sent after the time ran out does not count.
// Run: node tools/versus-clock-test.mjs
import { PlayMatch } from "../src/playroom.js";
let now = 1_000_000, fails = 0;
Date.now = () => now;
const ok = (c, t) => { console.log((c ? "PASS " : "FAIL ") + t); if (!c) fails++; };
const sock = (color) => ({ sent: [], a: { color, said: 0 }, deserializeAttachment() { return this.a; }, serializeAttachment(v) { this.a = v; }, send(m) { this.sent.push(JSON.parse(m)); }, close() {} });
async function game(tc = "3+2", fen) {
  const store = {}, socks = [sock("w"), sock("b")];
  const ctx = { storage: { get: async (k) => store[k], put: async (k, v) => (store[k] = v), setAlarm: async (t) => (store.alarm = t), deleteAlarm: async () => delete store.alarm }, getWebSockets: () => socks };
  const saved = [];
  const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({ first: async () => ({ pvp_rating: 800 }), sql, a }) }), batch: async (list) => saved.push(...list) } };
  const m = new PlayMatch(ctx, env);
  await m.fetch(new Request("https://match/init", { method: "POST", body: JSON.stringify({ id: "abcdefabcdef", white: { uid: 1, name: "W" }, black: { uid: 2, name: "B" }, tc }) }));
  if (fen) { m.st.fen = fen; }
  const mv = (color, uci) => m.webSocketMessage(socks[color === "w" ? 0 : 1], JSON.stringify({ t: "move", uci, ply: m.st.moves.length }));
  return { m, store, mv, saved };
}
{ // nobody moves: called off after a minute, no rating change saved
  const g = await game(); now += 61_000; await g.m.alarm();
  ok(g.m.st.status === "over" && g.m.st.result === "aborted" && g.saved.length === 0, "no first move in a minute calls the game off without a rating change");
}
{ // white runs out of time
  const g = await game("3+2"); await g.mv("w", "e2e4"); await g.mv("b", "e7e5");
  ok(g.m.st.clock.w === 180000 && g.m.st.clock.b === 180000, "the clocks start after both first moves");
  now += 10_000; await g.mv("w", "g1f3");
  ok(g.m.st.clock.w === 172000, "the mover's time is used and 2 s are added (" + g.m.st.clock.w + ")");
  now += 5_000; await g.mv("b", "b8c6"); now += 172_100;
  ok(g.store.alarm <= now, "the alarm is set for when White's time runs out");
  await g.m.alarm();
  ok(g.m.st.status === "over" && g.m.st.result === "0-1" && g.m.st.reason === "time" && g.saved.length === 3, "running out of time loses and the result is saved");
}
{ // a move sent after the flag fell does not count
  const g = await game("3+2"); await g.mv("w", "e2e4"); await g.mv("b", "e7e5");
  now += 181_000; await g.mv("w", "g1f3");
  ok(g.m.st.status === "over" && g.m.st.result === "0-1" && g.m.st.moves.length === 2, "a move after the time ran out loses on time instead");
}
{ // out of time, but the other side has only a king: draw
  const g = await game("3+2", "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1");
  await g.mv("w", "e2e3"); await g.mv("b", "e8d8"); now += 200_000; await g.m.alarm();
  ok(g.m.st.status === "over" && g.m.st.result === "1/2-1/2" && g.m.st.reason === "time", "time runs out against a lone king: a draw");
}
console.log(fails ? `${fails} CLOCK CHECKS FAILED` : "CLOCK CHECKS PASSED");
process.exit(fails ? 1 : 0);
