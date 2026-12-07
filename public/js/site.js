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
      ? `<a href="account.html" class="acct-link"><span class="acct-dot">${esc(me.user.name.trim()[0] || "?").toUpperCase()}</span>Account</a>`
      : `<a href="login.html">Log in</a><a class="btn btn-gold btn-sm" href="signup.html">Sign up</a>`;
  });
})();

// only mention Google sign-in once it is switched on
meReady.then((me) => { const g = document.getElementById("faqGoogle"); if (g && me.google) g.hidden = false; });

// footer year
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
