// Teacher sign-in: any account can sign in here, but only teacher accounts get into the coach dashboard.
(function () {
  const form = byId("loginForm"), err = byId("formErr");
  byId("googleBtn").href = "/api/auth/google?next=" + encodeURIComponent("/teacherlogin");
  const check = async () => {
    const me = await api("/api/me");
    if (me.teacher) { location.replace("/admin"); return true; }
    if (me.user) {
      err.innerHTML = `You are signed in as <b>${esc(me.user.name)}</b>, which is not a teacher account. <button class="link-btn" type="button" id="switchAcct">Log out and use another account</button>`;
      byId("switchAcct").onclick = async () => { try { await api("/api/logout", {}); } catch (e) {} location.reload(); };
    }
    return false;
  };
  meReady.then((me) => { byId("googleBox").hidden = !me.google; if (me.user) check(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries()), btn = form.querySelector("button[type=submit]");
    err.textContent = ""; btn.disabled = true; btn.textContent = "Signing in...";
    try { await api("/api/login", data); await check(); }
    catch (x) { err.textContent = x.message; }
    btn.disabled = false; btn.textContent = "Log in";
  });
})();
