// Coaches page: every coach's profile (name, title, age, about, links), from /api/teachers.
(function () {
  const box = byId("coachList");
  const card = (t) => `<article class="panel coach-profile">
      <div class="cp-top"><div class="cp-badge" aria-hidden="true">${esc(t.name.split(" ").map((w) => w[0]).join("").slice(0, 2))}</div>
        <div><h2>${esc(t.name)}</h2><p class="cp-meta">${t.title ? `<b class="cp-title">${esc(t.title)}</b>${t.title === "ACM" ? " Arena Candidate Master &middot; " : " &middot; "}` : ""}${t.age ? `${t.age} years old` : "Coach"}</p></div></div>
      ${t.bio ? `<p>${esc(t.bio)}</p>` : ""}
      ${t.links && t.links.length ? `<div class="cp-links">${t.links.map((l) => `<a class="btn btn-ghost btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}</div>` : ""}
      <a class="btn btn-gold" href="book.html?coach=${t.id}">Book with ${esc(t.name.split(" ")[0])}</a>
    </article>`;
  fetch("/api/teachers", { credentials: "same-origin" }).then((r) => r.json()).then((j) => {
    const list = (j && j.teachers) || [];
    box.innerHTML = list.length ? list.map(card).join("") : `<p class="muted">Coach profiles are coming soon.</p>`;
  }).catch(() => (box.innerHTML = `<p class="muted">Could not load the coaches. Please try again.</p>`));
})();
