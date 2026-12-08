// Emailed code step for sign up, log in and teacher log in.
// send(data) posts the form. When the server answers { needCode: true } the form's
// other fields hide and a 6 digit code box shows; the next submit sends the code too.
function codeStep(form, err) {
  const box = document.createElement("div");
  box.className = "code-step"; box.hidden = true;
  box.innerHTML = `<p class="code-note" id="codeNote"></p>
    <label>Code from your email<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" placeholder="6 digits"></label>
    <p class="code-links"><button class="link-btn" type="button" data-act="again">Send a new code</button><button class="link-btn" type="button" data-act="back">Change my details</button></p>`;
  form.insertBefore(box, err);
  const input = box.querySelector("input"), others = () => [...form.children].filter((el) => el !== box && el !== err && !el.matches("button[type=submit], .alt"));
  const show = (on, to) => {
    box.hidden = !on; others().forEach((el) => (el.hidden = on));
    const g = byId("googleBox"); if (g) { if (on) { g.dataset.was = g.hidden ? "1" : ""; g.hidden = true; } else if (g.dataset.was !== undefined) g.hidden = g.dataset.was === "1"; }
    if (on) { byId("codeNote").innerHTML = `We sent a 6 digit code to <b>${esc(to)}</b>. Check spam or junk too. It works for 10 minutes.`; input.value = ""; input.focus(); }
    else input.value = "";
  };
  input.addEventListener("input", () => { input.value = input.value.replace(/\D/g, "").slice(0, 6); if (input.value.length === 6) form.requestSubmit(); });
  box.addEventListener("click", async (e) => {
    const act = e.target.dataset && e.target.dataset.act; if (!act) return;
    if (act === "back") { show(false); err.textContent = ""; return; }
    e.target.disabled = true; err.textContent = "";
    try { const d = Object.fromEntries(new FormData(form).entries()); delete d.code; d.agree = !!new FormData(form).get("agree"); await form._send(d); err.textContent = "A new code is on its way."; err.classList.add("need-note"); }
    catch (x) { err.textContent = x.message; }
    setTimeout(() => (e.target.disabled = false), 45000);
  });
  return {
    active: () => !box.hidden,
    // returns true when the server wants a code (the box is now showing)
    handle(res, email) { if (res && res.needCode) { if (box.hidden) show(true, email); return true; } return false; },
    check() { if (!box.hidden && input.value.length !== 6) { err.textContent = "Please type the 6 digit code from your email."; input.focus(); return false; } return true; },
  };
}
