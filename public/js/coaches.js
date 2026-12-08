// Coaches page: every coach's profile (name, title, age, about, links), from /api/teachers.
(function () {
  const box = byId("coachList");
  const first = (t) => esc(t.name.split(" ")[0]);
  // a short default "about" until the coach writes their own in My profile
  const about = (t) => t.bio ? esc(t.bio)
    : t.title === "ACM" ? "Holds the Arena Candidate Master title. Coaches every level, from first moves to tournament play, with lessons built around your own games."
    : "Coaches every level, from first moves to tournament play, with lessons built around your own games.";
  const card = (t) => `<article class="panel coach-profile">
      <div class="cp-top"><div class="cp-badge" aria-hidden="true">${esc(t.name.split(" ").map((w) => w[0]).join("").slice(0, 2))}</div>
        <div><h2>${esc(t.name)}</h2><p class="cp-meta">${t.title ? `<b class="cp-title">${esc(t.title)}</b>${t.title === "ACM" ? " Arena Candidate Master &middot; " : " &middot; "}` : ""}${t.age ? `${t.age} years old` : "Coach"}</p></div></div>
      <p class="cp-about">${about(t)}</p>
      <ul class="cp-facts">
        <li><b>Lessons</b><span>Online and in person</span></li>
        <li><b>Levels</b><span>Beginner 1 to Advanced 5</span></li>
        <li><b>Length</b><span>30 minutes or 1 hour</span></li>
      </ul>
      ${t.links && t.links.length ? `<div class="cp-links">${t.links.map((l) => `<a class="btn btn-ghost btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}</div>` : ""}
      <a class="btn btn-gold cp-book" href="book.html?coach=${t.id}">Book with ${first(t)}</a>
    </article>`;
  fetch("/api/teachers", { credentials: "same-origin" }).then((r) => r.json()).then((j) => {
    const list = (j && j.teachers) || [];
    box.innerHTML = list.length ? list.map(card).join("") : `<p class="muted">Coach profiles are coming soon.</p>`;
  }).catch(() => (box.innerHTML = `<p class="muted">Could not load the coaches. Please try again.</p>`));
})();
