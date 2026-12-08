// Owner page (/__owner/vidishistuff): the admin key gives this browser a pass to the whole site,
// even during maintenance, until the owner takes every pass back in the coach dashboard.
(function () {
  const form = byId("ownerForm"), err = byId("formErr"), btn = form.querySelector("button[type=submit]");
  const done = () => { form.hidden = true; byId("ownerIntro").hidden = true; byId("ownerDone").hidden = false; };
  api("/api/owner/pass").then((r) => r.pass && done()).catch(() => {});
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = form.key.value;
    err.textContent = "";
    if (!key) return (err.textContent = "Please type the admin key.");
    btn.disabled = true; btn.textContent = "Checking...";
    try { await api("/api/owner/pass", { key }); done(); }
    catch (x) { err.textContent = x.message; }
    btn.disabled = false; btn.textContent = "Enter";
  });
})();
