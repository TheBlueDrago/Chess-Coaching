// Serves the Royal Fork site at royalfork.thebluedragonstriker.workers.dev by passing every request
// to the main Worker (royalefork), which keeps the database, secrets and classrooms.
export default { fetch: (req, env) => env.SITE.fetch(req) };
