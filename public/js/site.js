// Shared by every page: the API helper, the account links in the menu, and the mobile menu.
const api = async (path, data) => {
  const r = await fetch(path, data === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Please try again."), { status: r.status, data: j });
  return j;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (c) => "$" + (c / 100).toFixed(c % 100 ? 2 : 0);
const byId = (id) => document.getElementById(id);
const flash = (html, kind = "") => { const f = byId("flash"); if (f) f.innerHTML = html ? `<div class="note ${kind}" style="margin-bottom:18px">${html}</div>` : ""; };
let ME = null;
const meReady = api("/api/me").then((j) => (ME = j)).catch(() => (ME = { user: null }));

(function nav() {
  const toggle = document.querySelector(".nav-toggle"), links = document.querySelector(".nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open);
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    links.addEventListener("click", (e) => { if (e.target.closest("a")) { links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); } });
  }
  const slot = document.querySelector("[data-account]");
  if (!slot) return;
  meReady.then((me) => {
    slot.innerHTML = me.user
      ? (me.teacher ? `<a href="admin.html">Teacher</a>` : "") + `<a href="account.html" class="acct-link"><span class="acct-dot">${esc(me.user.name.trim()[0] || "?").toUpperCase()}</span>Dashboard</a>`
      : `<a href="login.html">Log in</a><a class="btn btn-gold btn-sm" href="signup.html">Sign up</a>`;
  });
})();

// only mention Google sign-in once it is switched on
meReady.then((me) => { const g = document.getElementById("faqGoogle"); if (g && me.google) g.hidden = false; });

// footer year
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

// "Your class is starting" popup on every page, when a lesson or master class is open to join
meReady.then(async (me) => {
  if (!me.user || /class/.test(location.pathname)) return;
  try {
    const [b, m] = await Promise.all([api("/api/bookings"), me.user.plan === "master" ? api("/api/masterclasses") : { classes: [] }]);
    const open = [...(b.bookings || []).filter((x) => x.joinable), ...(m.classes || []).filter((x) => x.joinable)][0];
    if (!open || sessionStorage.getItem("rf-pop-" + open.room)) return;
    const st = document.createElement("style");
    st.textContent = ".class-pop{position:fixed;right:18px;bottom:18px;z-index:60;background:#f4ead9;color:#14110f;border-radius:16px;padding:16px 18px;box-shadow:0 24px 60px rgba(0,0,0,.45);max-width:340px;border:2px solid #c9973f}.class-pop b{display:block;font-size:1.05rem}.class-pop .pop-row{display:flex;gap:8px;margin-top:10px}.class-pop .btn-ghost{color:#14110f;border-color:#b9ab95}@media (max-width:520px){.class-pop{left:12px;right:12px;bottom:12px;max-width:none}}";
    document.head.appendChild(st);
    const [h, mi] = open.time.split(":").map(Number), t = `${((h + 11) % 12) + 1}:${String(mi).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    const pop = document.createElement("div"); pop.className = "class-pop"; pop.setAttribute("role", "alert");
    pop.innerHTML = `<b>Your class is open</b><span>${open.title ? esc(open.title) + ", " : ""}${t} CT. Join on this website, no app needed.</span><div class="pop-row"><a class="btn btn-gold btn-sm" href="class.html?room=${open.room}">Join class</a><button class="btn btn-ghost btn-sm" type="button">Later</button></div>`;
    pop.querySelector("button").onclick = () => { sessionStorage.setItem("rf-pop-" + open.room, "1"); pop.remove(); };
    document.body.appendChild(pop);
  } catch (e) {}
});
