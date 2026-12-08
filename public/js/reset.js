// Forgot password: email + new password, then the 6 digit code from the email.
(function () {
  const form = byId("resetForm"), err = byId("formErr"), btn = form.querySelector("button[type=submit]");
  const step = codeStep(form, err);
  form._send = (d) => api("/api/reset", d);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    err.textContent = ""; err.classList.remove("need-note");
    if (!step.active() && String(data.password || "").length < 8) return (err.textContent = "Your new password needs at least 8 characters.");
    if (!step.check()) return;
    if (!step.active()) delete data.code;
    btn.disabled = true; btn.textContent = step.active() ? "Checking the code..." : "Sending the code...";
    try {
      const r = await form._send(data);
      if (step.handle(r, data.email)) { btn.disabled = false; btn.textContent = "Save my new password"; return; }
      const me = await api("/api/me");
      location.replace(me.teacher ? "/admin" : "account.html");
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = step.active() ? "Save my new password" : "Email me a code"; }
  });
})();
