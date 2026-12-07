// Log in and sign up forms.
(function () {
  const form = byId("loginForm") || byId("signupForm"), isSignup = form.id === "signupForm";
  const next = new URLSearchParams(location.search).get("next");
  const go = () => (location.href = next && /^[a-z0-9-]+\.html([?#].*)?$/i.test(next) ? next : "account.html");
  meReady.then((me) => { if (me.user) go(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form), data = Object.fromEntries(f.entries()), err = byId("formErr"), btn = form.querySelector("button[type=submit]");
    data.agree = !!f.get("agree");
    err.textContent = "";
    if (isSignup && !data.agree) return (err.textContent = "Please agree to the Terms of Service.");
    btn.disabled = true; btn.textContent = isSignup ? "Creating your account..." : "Logging in...";
    try { await api(isSignup ? "/api/signup" : "/api/login", data); go(); }
    catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = isSignup ? "Create account" : "Log in"; }
  });
  // keep the "next" page when switching between log in and sign up
  if (next) form.querySelectorAll(".alt a").forEach((a) => (a.href += "?next=" + encodeURIComponent(next)));
})();
