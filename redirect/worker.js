// The old address forwards to the new one.
export default { fetch(req) { const u = new URL(req.url); return Response.redirect("https://royalfork.thebluedragonstriker.workers.dev" + u.pathname + u.search, 301); } };
