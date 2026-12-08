// Every page except the home page (and log in, sign up, terms) needs an account.
// Loaded in <head>: hides the page until we know you are signed in, otherwise sends you to log in.
(function () {
  if (/[?&]t=/.test(location.search) && /class/.test(location.pathname)) return; // the coach joins a class with a signed coach link
  document.documentElement.classList.add("gate-wait");
  // never leave the page blank: if the check is slow (for example right after an update), show the page anyway
  const show = () => document.documentElement.classList.remove("gate-wait");
  setTimeout(show, 4000);
  window.addEventListener("pageshow", (e) => { if (e.persisted) show(); });
  let page = location.pathname.replace(/^\//, "") || "index.html";
  if (!/\.html$/.test(page)) page += ".html"; // Cloudflare serves /book for book.html
  const back = page + location.search;
  fetch("/api/me", { credentials: "same-origin", headers: { accept: "application/json" } })
    .then((r) => r.json())
    .then((me) => {
      if (me && me.user) show();
      else location.replace("login.html?next=" + encodeURIComponent(back) + "&need=1");
    })
    .catch(show);
})();
