// Log in and sign up forms.
(function () {
  const form = byId("loginForm") || byId("signupForm"), isSignup = form.id === "signupForm";
  const next = new URLSearchParams(location.search).get("next");
  const go = () => (location.href = next && /^[a-z0-9-]+\.html([?#].*)?$/i.test(next) ? next : "account.html");
  const qs = new URLSearchParams(location.search), gErr = { closed: "This account has been closed. Please contact the coach if you think this is a mistake.", off: "Google sign-in is not switched on yet. Please use your email for now.", expired: "That Google sign-in took too long. Please try again.", canceled: "Google sign-in was canceled.", error: "Google sign-in did not work. Please try again.", unverified: "Your Google email is not verified, so we could not use it." }[qs.get("google")];
  if (gErr) byId("formErr").textContent = gErr;
  else if (qs.get("need")) { byId("formErr").textContent = "Please log in or create a free account to use that page."; byId("formErr").classList.add("need-note"); }
  const target = next && /^[a-z0-9-]+.html([?#].*)?$/i.test(next) ? "/" + next : "/account";
  byId("googleBtn").href = "/api/auth/google?next=" + encodeURIComponent(target);
  meReady.then((me) => { if (me.user) return go(); byId("googleBox").hidden = !me.google; });
  const label = isSignup ? "Create account" : "Log in", step = codeStep(form, byId("formErr"));
  form._send = (d) => api(isSignup ? "/api/signup" : "/api/login", d);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form), data = Object.fromEntries(f.entries()), err = byId("formErr"), btn = form.querySelector("button[type=submit]");
    data.agree = !!f.get("agree");
    err.textContent = ""; err.classList.remove("need-note");
    if (isSignup && !(+data.age >= 1)) return (err.textContent = "Please enter the student's age.");
    if (isSignup && +data.age < 6) return (err.textContent = "Students need to be 6 years old or older.");
    if (isSignup && !data.agree) return (err.textContent = "Please agree to the Terms of Service.");
    if (!step.check()) return;
    if (!step.active()) delete data.code;
    btn.disabled = true; btn.textContent = step.active() ? "Checking the code..." : isSignup ? "Creating your account..." : "Logging in...";
    try {
      const r = await form._send(data);
      if (step.handle(r, data.email)) { btn.disabled = false; btn.textContent = isSignup ? "Finish making my account" : "Log in"; return; }
      go();
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = step.active() ? (isSignup ? "Finish making my account" : "Log in") : label; }
  });
  // keep the "next" page when switching between log in and sign up
  if (next) form.querySelectorAll(".alt a").forEach((a) => (a.href += "?next=" + encodeURIComponent(next) + (qs.get("need") ? "&need=1" : "")));
})();
