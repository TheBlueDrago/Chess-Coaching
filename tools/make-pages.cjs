// Writes the app pages (login, signup, account, book, puzzles, play, courses, terms, coach) with one shared header and footer.
// Run: node tools/make-pages.cjs
// OUT OF DATE since 2026-12-08: the pages in public/ were edited by hand after this was last run (pass panel, launch checklist,
// delete account and more). Running it would overwrite those edits, so it stops unless you pass --force.
if (!process.argv.includes("--force")) { console.log("make-pages is out of date and would overwrite hand edits in public/. Edit the pages directly, or pass --force."); process.exit(1); }
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "public");
const KNIGHT = `<img class="brand-logo" src="logo.svg" width="32" height="32" alt="">`; // golden knight facing left, with a crown

function page({ file, title, desc, on, body, scripts = [], board = false }) {
  const nav = [["book.html", "Book"], ["puzzles.html", "Puzzles"], ["play.html", "Bots"], ["coaches.html", "Coaches"], ["courses.html", "Courses"]]
    .map(([h, t]) => `<a href="${h}"${on === h ? ' class="on" aria-current="page"' : ""}>${t}</a>`).join("\n      ");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">${file === "404.html" ? `<base href="/">` : ""}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | Royal Fork Chess Coaching</title>
  <meta name="description" content="${desc}">${["admin.html", "account.html"].includes(file) ? `
  <meta name="robots" content="noindex">` : ""}
  <meta name="theme-color" content="#14110f">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">${["book.html", "puzzles.html", "play.html", "courses.html", "homework.html"].includes(file) ? `
  <style>.gate-wait body{visibility:hidden}</style><script src="js/gate.js"></script>` : ""}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,700;1,9..144,500&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="styles.css">
  ${board ? '<link rel="stylesheet" href="assess.css">\n  ' : ""}<link rel="stylesheet" href="pages.css">
</head>
<body class="app-page"${["book.html", "puzzles.html", "play.html", "courses.html", "homework.html"].includes(file) ? " data-need-login" : ""}>
  <header class="nav">
    <a class="brand" href="index.html" aria-label="Royal Fork Chess Coaching home">${KNIGHT}<span>Royal Fork Chess Coaching</span></a>
    <button class="nav-toggle" aria-label="Open menu" aria-expanded="false"><span></span><span></span></button>
    <nav class="nav-links">
      ${nav}
      <span class="nav-account" data-account></span>
    </nav>
  </header>
  <main class="app-main">
${body}
  </main>
  <footer class="footer">
    <div class="wrap footer-grid">
      <a class="brand" href="index.html">${KNIGHT.replace(/width="32" height="32"/, 'width="28" height="28"')}<span>Royal Fork Chess Coaching</span></a>
      <nav><a href="index.html">Home</a><a href="assessment.html">Assessment</a><a href="book.html">Book</a><a href="terms.html">Terms of Service</a></nav>
      <small>&copy; <span data-year></span> Royal Fork Chess Coaching</small>
    </div>
  </footer>
  <script src="js/config.js"></script>
  <script src="js/site.js"></script>
${scripts.map((s) => `  <script src="${s}"></script>`).join("\n")}
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT, file), html);
}

/* ---------- login / signup ---------- */
page({ file: "login.html", title: "Log in", desc: "Log in to your Royal Fork Chess Coaching account.", scripts: ["js/auth.js"], body: `
    <div class="auth">
      <h1>Welcome back</h1>
      <p>Log in to book lessons, train with puzzles and bots, and open your courses.</p>
      <div class="g-wrap" id="googleBox" hidden>
        <a class="g-btn" id="googleBtn" href="/api/auth/google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg><span>Continue with Google</span></a>
        <div class="or"><span>or</span></div>
      </div>
      <form class="form" id="loginForm" novalidate>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <p class="form-err" id="formErr" role="alert"></p>
        <button class="btn btn-gold" type="submit">Log in</button>
        <p class="alt">New here? <a href="signup.html">Create an account</a></p>
      </form>
    </div>` });

page({ file: "signup.html", title: "Sign up", desc: "Create a free Royal Fork Chess Coaching account.", scripts: ["js/auth.js"], body: `
    <div class="auth">
      <h1>Create your account</h1>
      <p>Free to make. Book lessons, buy courses, or join a membership for monthly classes, puzzles and bots.</p>
      <div class="g-wrap" id="googleBox" hidden>
        <a class="g-btn" id="googleBtn" href="/api/auth/google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg><span>Sign up with Google</span></a>
        <p class="g-note">By continuing with Google you agree to the <a href="terms.html" target="_blank">Terms of Service</a>. Under 13? A parent or guardian must create the account.</p>
        <div class="or"><span>or</span></div>
      </div>
      <form class="form" id="signupForm" novalidate>
        <label>Your name<input name="name" autocomplete="name" required maxlength="80"></label>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="new-password" required minlength="8" placeholder="At least 8 characters"></label>
        <label class="check"><input type="checkbox" name="agree" required><span>I agree to the <a href="terms.html" target="_blank">Terms of Service</a>, including that some classes may be canceled. Under 13? A parent or guardian must create the account.</span></label>
        <p class="form-err" id="formErr" role="alert"></p>
        <button class="btn btn-gold" type="submit">Create account</button>
        <p class="alt">Already have an account? <a href="login.html">Log in</a></p>
      </form>
    </div>` });

/* ---------- account ---------- */
page({ file: "account.html", title: "My dashboard", desc: "Your Royal Fork Chess Coaching dashboard.", scripts: ["js/account.js"], body: `
    <div class="app-wrap" id="acct">
      <div class="app-head"><h1 id="hello">My dashboard</h1><p id="helloSub">Loading...</p></div>
      <div id="flash"></div>
      <div class="acct-grid">
        <div>
          <section class="panel" id="progPanel"><h2>Your progress</h2><div class="dash-stats" id="dashStats"></div></section>
          <section class="panel" id="hwPanel"><h2>Homework from the coach</h2><div class="bk-list" id="hwList"><p class="muted">Loading...</p></div></section>
          <section class="panel" id="planPanel"><h2>Membership</h2><div id="planBody"></div></section>
          <section class="panel"><h2>Your lessons</h2><div class="bk-list" id="bkList"><p class="muted">Loading...</p></div><a class="btn btn-gold btn-sm" href="book.html" style="margin-top:16px">Book a lesson</a></section>
          <section class="panel" id="mcBox" hidden><h2>Master classes</h2><p class="muted">A complimentary group class for Master members. Tap "I'm coming" so the coach knows. If nobody signs up, it is canceled.</p><div class="bk-list" id="mcList"><p class="muted">Loading...</p></div></section>
        </div>
        <div>
          <section class="panel"><h2>Train</h2><div class="quick" id="quick"></div></section>
          <section class="panel"><h2>Class quiz scores</h2><div class="bk-list" id="qzList"><p class="muted">Loading...</p></div></section>
          <section class="panel"><h2>Account</h2><p id="acctEmail" class="muted"></p><button class="btn btn-ghost btn-sm" id="logoutBtn">Log out</button>
            <details class="del-acct pw-acct"><summary>Change password</summary>
              <form id="pwForm2" class="del-form"><label id="pwCurL">Current password<input type="password" id="pwCur" autocomplete="current-password"></label>
                <label>New password (at least 8 characters)<input type="password" id="pwNew" autocomplete="new-password" minlength="8"></label>
                <p class="form-err" id="pwErr" role="alert"></p>
                <button class="btn btn-gold btn-sm" type="submit" style="justify-self:start">Save new password</button></form></details>
            <details class="del-acct"><summary>Delete my account</summary>
              <form id="delForm" class="del-form"><p class="muted">This deletes the account and everything saved with it: lessons, practice plans, homework, puzzle rating and courses. It cannot be undone. Upcoming lessons must be canceled first, and a paid membership canceled.</p>
                <label id="delPassL">Password<input type="password" id="delPass" autocomplete="current-password"></label>
                <label id="delTypeL" hidden>Type DELETE to confirm<input id="delType" autocomplete="off"></label>
                <p class="form-err" id="delErr" role="alert"></p>
                <button class="btn btn-danger btn-sm" type="submit">Delete my account for good</button></form></details></section>
        </div>
      </div>
    </div>` });

/* ---------- book ---------- */
page({ file: "book.html", title: "Book a lesson", desc: "Book a chess lesson on Saturday or Sunday, online or in person.", on: "book.html", scripts: ["js/book.js"], body: `
    <div class="app-wrap">
      <div class="app-head"><h1>Book a lesson</h1><p>Lessons are on Saturdays and Sundays. One class a day. Pick an open day on the calendar and a time (Central Time). The coach gets your request and accepts it. Single lessons are paid after that, at least 24 hours before the lesson.</p></div>
      <div id="flash"></div>
      <div class="book-grid2">
        <section class="panel">
          <div class="choices">
            <div class="seg" id="lenSeg" role="group" aria-label="Lesson length"><button data-len="30" class="on">30 minutes</button><button data-len="60">1 hour</button></div>
            <div class="seg" id="modeSeg" role="group" aria-label="Online or in person"><button data-mode="online" class="on">Online</button><button data-mode="offline">In person</button></div>
          </div>
          <div class="days cal" id="days"></div>
          <div class="times" id="times"><p class="muted">Loading free times...</p></div>
        </section>
        <aside class="panel summary">
          <h2>Your lesson</h2>
          <dl><dt>Length</dt><dd id="sLen">30 minutes</dd><dt>Type</dt><dd id="sMode">Online</dd><dt>When</dt><dd id="sWhen">Pick a time</dd></dl>
          <div class="total" id="sPrice">$15</div>
          <p class="muted" id="sNote"></p>
          <label class="lvl-pick" for="teacher">Your teacher<select id="teacher" required><option value="">Loading teachers...</option></select></label>
          <label class="lvl-pick" for="level">Your level<select id="level" required><option value="">Choose your level</option><option>Beginner 1</option><option>Beginner 2</option><option>Beginner 3</option><option>Intermediate 1</option><option>Intermediate 2</option><option>Intermediate 3</option><option>Intermediate 4</option><option>Advanced 1</option><option>Advanced 2</option><option>Advanced 3</option><option>Advanced 4</option><option>Advanced 5</option></select></label><small class="muted lvl-help" id="levelHelp">Not sure? <a href="assessment.html">Take the assessment</a> to find your level.</small>
          <textarea id="notes" placeholder="Anything I should know? Your goals, rating, or a game to look at." maxlength="600"></textarea>
          <button class="btn btn-gold" id="bookBtn" disabled>Pick a time</button>
          <p class="form-err" id="bookErr" role="alert"></p>
        </aside>
      </div>
    </div>` });

/* ---------- puzzles ---------- */
page({ file: "puzzles.html", title: "Puzzles", desc: "Members' chess puzzles.", on: "puzzles.html", board: true, scripts: ["js/engine.js", "js/board.js", "js/puzzles.js"], body: `
    <div class="trainer" id="trainer" hidden>
      <div class="board-col"><div id="pzBoard"></div></div>
      <aside class="side">
        <p class="side-meta" id="pzCount">Puzzles</p>
        <h2 class="side-title" id="pzTask">Loading...</h2>
        <div class="pz-msg" id="pzMsg" role="status" aria-live="polite"></div>
        <div class="side-btns">
          <button class="btn btn-ghost btn-sm" id="pzSkip">Show the answer</button>
          <button class="btn btn-gold btn-sm" id="pzNext" hidden>Next puzzle</button>
        </div>
        <div class="pz-stats" id="pzStats"></div>
        <div class="seg" id="lvlSeg" style="margin-top:18px" role="group" aria-label="Puzzle type"><button data-l="all" class="on">Both</button><button data-l="mate">Checkmates</button><button data-l="win">Win material</button></div>
        <p class="muted small-note" style="margin-top:12px">Puzzles are picked near your puzzle rating. Solve one and your rating goes up; miss one and it goes down.</p>
        <p class="muted" id="pzStreak" style="margin-top:10px"></p>
      </aside>
    </div>
    <div class="app-wrap" id="gate"></div>` });

/* ---------- bots ---------- */
page({ file: "play.html", title: "Play the bots", desc: "Members can play five chess bots.", on: "play.html", board: true, scripts: ["js/engine.js", "js/board.js", "js/play.js"], body: `
    <div class="app-wrap" id="pickBot" hidden>
      <div class="app-head"><h1>Play the bots</h1><p>Five bots, from gentle to tough. Pick one and a color.</p></div>
      <section class="panel">
        <div class="bots" id="bots"></div>
        <div class="choices" style="margin:22px 0 0">
          <div class="seg" id="colorSeg" role="group" aria-label="Your color"><button data-c="w" class="on">White</button><button data-c="r">Random</button><button data-c="b">Black</button></div>
          <button class="btn btn-gold" id="playBtn">Play</button>
        </div>
      </section>
    </div>
    <div class="trainer" id="gameView" hidden>
      <div class="board-col">
        <div class="player-tag"><span class="dot bot"></span><b id="botName">Bot</b><span class="caps" id="capsTop"></span></div>
        <div id="gameBoard"></div>
        <div class="player-tag"><span class="dot you"></span><b>You</b><span class="caps" id="capsBottom"></span></div>
      </div>
      <aside class="side">
        <p class="side-meta">Game</p>
        <h2 class="side-title" id="gameStatus">Your move</h2>
        <div class="moves" id="moveList"></div>
        <div class="side-btns">
          <button class="btn btn-ghost btn-sm" id="undoBtn">Take back</button>
          <button class="btn btn-ghost btn-sm" id="resignBtn">Resign</button>
          <button class="btn btn-gold btn-sm" id="newBtn">New game</button>
        </div>
      </aside>
    </div>
    <div class="app-wrap" id="gate"></div>` });

/* ---------- courses ---------- */
page({ file: "courses.html", title: "Courses", desc: "Chess courses on tactics, openings and endgames: video lessons, quizzes and practice.", on: "courses.html", board: true, scripts: ["js/engine.js", "js/board.js", "js/lessonvideo.js", "js/courses.js"], body: `
    <div class="app-wrap">
      <div id="flash"></div>
      <div id="listView">
        <div class="app-head"><h1>Courses</h1><p>Every lesson is a short video, a quiz and practice on the board, like a real chess class. Anyone with an account can buy a course. Starter members pay half price, and Master includes every course.</p></div>
        <div class="course-list" id="courseList"><p class="muted">Loading...</p></div>
      </div>
      <div id="readView" hidden>
        <div class="app-head"><a class="link-btn" href="courses.html">All courses</a><h1 id="cTitle"></h1></div>
        <div class="reader">
          <nav class="toc" id="toc" aria-label="Lessons"></nav>
          <div class="lesson">
            <div class="board-col"><div id="lessonBoard"></div></div>
            <div class="lesson-text panel" id="lessonText"></div>
          </div>
        </div>
      </div>
    </div>` });

/* ---------- coach page ---------- */
page({ file: "admin.html", title: "Coach dashboard", desc: "Coach dashboard.", scripts: ["js/admin.js"], body: `
    <div class="app-wrap">
      <div class="app-head"><h1>Coach dashboard</h1><p>Your classes, booking requests, members, master classes and days off.</p></div>
      <section class="panel key-card" id="keyPanel"><h2>Teacher sign-in</h2><p class="muted">This dashboard is for teachers. Sign in with your teacher account to see your classes and start them.</p>
        <p><a class="btn btn-gold" href="/__teacher/teacherlogin">Sign in as a teacher</a></p>
        <p class="muted cl-small">Or use the coach key (the ADMIN_KEY set in Cloudflare):</p>
        <form class="inline-form" id="keyForm"><input type="password" id="keyIn" placeholder="Coach key" aria-label="Coach key" autocomplete="current-password"><button class="btn btn-gold btn-sm">Open</button></form>
        <p class="form-err" id="keyErr"></p>
      </section>
      <div id="adminBody" hidden>
        <p class="setup-note" id="setupNote" hidden></p>
        <div class="stats" id="stats"></div>
        <div class="coach-top">
          <section class="panel next-card" id="nextCard"></section>
          <section class="panel"><h2>Needs your answer</h2><div class="req-list" id="reqList"></div></section>
        </div>
        <section class="panel">
          <div class="cal-head coach-cal-head"><button class="cal-nav" id="ccPrev" aria-label="Previous month">&lsaquo;</button><h2 id="ccTitle">Classes</h2><button class="cal-nav" id="ccNext" aria-label="Next month">&rsaquo;</button></div>
          <div class="coach-cal" id="coachCal"></div>
          <p class="cal-key"><i class="st-requested"></i>New request <i class="st-confirmed"></i>Accepted <i class="st-paid"></i>Paid or membership <i class="st-done"></i>Done <i class="st-master"></i>Master class</p>
          <div class="class-detail" id="classDetail" hidden></div>
        </section>
        <section class="panel"><h2>All lessons <span class="count-pill" id="reqCount"></span> <button class="btn btn-ghost btn-sm csv-btn" id="csvBtn" type="button">Download CSV</button></h2><p class="muted">Accept or decline new requests. Declined membership classes become make-up classes. Single lessons not paid 24 hours before they start are canceled by themselves.</p><div class="table-wrap"><table class="admin-table" id="bkTable"></table></div></section>
        <section class="panel"><h2>Master classes</h2><p>A free group class for Master members. Every Master member is emailed (when email is on) and can tap "I'm coming". If nobody signs up, it is canceled 1 hour before.</p>
          <form class="inline-form" id="mcForm"><input name="title" placeholder="Title, for example: Endgame secrets" maxlength="120" required><input type="date" name="date" required><input type="time" name="time" step="1800" required><select name="len"><option value="60">1 hour</option><option value="30">30 min</option><option value="90">90 min</option><option value="120">2 hours</option></select><input name="details" placeholder="Details (online link is sent separately)" maxlength="600"><button class="btn btn-gold btn-sm">Announce</button></form>
          <div class="table-wrap" style="margin-top:12px"><table class="admin-table" id="mcTable"></table></div></section>
        <section class="panel"><h2>Cancel a whole day</h2><p>Every lesson that day is canceled. Paid lessons are refunded (when online payment is on). Members, and single lessons canceled within 24 hours, get a make-up class.</p>
          <form class="inline-form" id="blockForm"><input type="date" name="date" required><input name="reason" placeholder="Reason, for example: tournament" maxlength="200"><button class="btn btn-gold btn-sm">Cancel this day</button></form>
          <div id="blockedList" style="margin-top:12px"></div></section>
        <div class="grid2">
          <section class="panel"><h2>Set a membership</h2><p>For members who pay you another way.</p>
            <form class="inline-form" id="planForm"><input name="email" type="email" placeholder="Student email" required><select name="plan"><option value="starter">Starter</option><option value="master">Master</option><option value="none">None</option></select><input name="months" type="number" min="1" max="12" value="1" style="width:80px" aria-label="Months"><button class="btn btn-gold btn-sm">Save</button></form></section>
          <section class="panel"><h2>Make-up classes and courses</h2>
            <form class="inline-form" id="creditForm"><input name="email" type="email" placeholder="Student email" required><select name="len"><option value="30">30 min</option><option value="60">1 hour</option></select><input name="n" type="number" value="1" min="-10" max="10" style="width:70px" aria-label="How many"><button class="btn btn-gold btn-sm">Add make-up</button></form>
            <form class="inline-form" id="courseForm" style="margin-top:10px"><input name="email" type="email" placeholder="Student email" required><select name="course"><option value="tactics">Tactics Toolkit</option><option value="openings">Openings Made Simple</option><option value="endgames">Endgame Essentials</option></select><button class="btn btn-gold btn-sm">Give course</button></form></section>
        </div>
        <section class="panel"><h2>Homework and quizzes</h2><p>Send a student puzzles to practice. They see it on their dashboard, and you see the score here. In an online class, use the Quiz box to quiz everyone live.</p>
          <form class="inline-form" id="hwForm"><input name="email" type="email" placeholder="Student email" required><input name="title" placeholder="Title, like Forks practice" maxlength="80"><input name="count" type="number" min="1" max="20" value="5" title="Number of puzzles"><input name="rating" type="number" min="400" max="2400" step="50" placeholder="Rating (blank: theirs)"><select name="kind"><option value="all">Both kinds</option><option value="mate">Checkmates</option><option value="win">Win material</option></select><input name="note" placeholder="Note for the student" maxlength="300"><button class="btn btn-gold btn-sm">Send homework</button></form>
          <div class="table-wrap"><table class="admin-table" id="hwTable"></table></div>
          <div class="table-wrap" style="margin-top:14px"><table class="admin-table" id="qzTable"></table></div></section>
        <section class="panel" id="lvPanel"><h2>Lesson videos</h2><p>Every lesson already has a board video that plays by itself. To use your own video instead, upload it to YouTube (Unlisted is fine), paste the link here, and it plays in that lesson. Leave the link empty and save to go back to the board video.</p>
          <form class="inline-form" id="lvForm"><select name="course" id="lvCourse" aria-label="Course"></select><select name="lesson" id="lvLesson" aria-label="Lesson"></select><input name="url" placeholder="YouTube link" maxlength="200"><button class="btn btn-gold btn-sm">Save video</button></form>
          <div class="table-wrap"><table class="admin-table" id="lvTable"></table></div></section>
        <section class="panel"><h2>Students</h2><div class="table-wrap"><table class="admin-table" id="userTable"></table></div></section>
        <p class="coach-toast" id="adminMsg" role="status" aria-live="polite"></p>
      </div>
    </div>` });

/* ---------- terms ---------- */
page({ file: "terms.html", title: "Terms of Service", desc: "Royal Fork Chess Coaching Terms of Service.", body: `
    <article class="legal">
      <div class="app-head"><h1>Terms of Service</h1><p class="upd">Last updated: December 7, 2026</p></div>
      <p>These terms explain how lessons, memberships, courses and accounts work at Royal Fork Chess Coaching ("we", "us", "the coach"). By creating an account, booking a lesson, joining a membership or buying a course, you agree to these terms.</p>

      <h2>1. Lessons</h2>
      <ul>
        <li>Chess coaching happens on <b>Saturdays and Sundays only</b>. There is <b>one class each day</b>, so two classes a weekend. A day that is already booked cannot be picked; please choose another weekend. All times are Central Time.</li>
        <li>Online lessons cost <b>$15 for 30 minutes</b> and <b>$25 for 1 hour</b>.</li>
        <li>In-person (offline) lessons cost <b>$25 for 30 minutes</b> and <b>$45 for 1 hour</b>.</li>
        <li>In-person lessons are arranged through our WhatsApp group. To take an in-person lesson you need to join the group and tell the coach. <b>The address is shared only in the WhatsApp chat and is never posted on this website.</b> A parent or guardian should arrange in-person lessons for students under 18.</li>
      </ul>

      <h2>Booking and paying</h2>
      <ul>
        <li>When you book, your booking is a <b>request</b>. The coach is notified and accepts or declines it. The coach can decline a time when the coach is not available.</li>
        <li>Single lessons are paid after the coach accepts them. <b>You must pay at least 24 hours before the lesson starts, or you will not get the class</b> and it is canceled automatically.</li>
        <li>Lessons must be booked at least 36 hours ahead, so there is time to accept and pay.</li>
        <li>If the coach declines a membership class, you get a make-up class. If the coach declines a single lesson that you already paid for, you get a refund.</li>
      </ul>

      <h2>2. Cancellations: classes may not happen</h2>
      <ul>
        <li><b>Some classes might get canceled and might not happen.</b> The coach may need to cancel or move a class, for example because of illness, travel, tournaments or other commitments. We will try to tell you as early as we can.</li>
        <li>If the coach cancels a single lesson <b>more than 24 hours before</b> it begins, it stays canceled. If the coach cancels <b>within the 24 hours</b> before it begins, you get a <b>refund plus a make-up class</b>.</li>
        <li>If the coach cancels a membership class, you get a <b>make-up class</b> that you can book on another weekend.</li>
        <li>You can cancel your own lesson on your account page up to 24 hours before it starts. Paid single lessons canceled in time are refunded. Within 24 hours, please message the coach.</li>
        <li>If you miss a lesson without canceling, it may not be refunded or made up, unless the coach agrees.</li>
      </ul>

      <h2>3. Refunds</h2>
      <ul>
        <li><b>You pay 24 hours before the class begins, and only then.</b> Payment opens on your account page when the coach accepts the lesson and closes 24 hours before it begins. You cannot pay at any other time, such as at the lesson or after it.</li>
        <li><b>The coach cancels more than 24 hours before:</b> the lesson stays canceled. If you already paid, the payment is returned.</li>
        <li><b>The coach cancels within the 24 hours before:</b> you get a refund plus a make-up class to book on another weekend.</li>
        <li>Refunds go back to the card you paid with and can take 5 to 10 business days to appear, depending on your bank.</li>
        <li>If something goes wrong with a payment or a purchase, contact us and we will work it out with you, including a refund where it is fair.</li>
      </ul>

      <h2>4. Memberships</h2>
      <ul>
        <li>Memberships are <b>charged every month</b> until you cancel.</li>
        <li><b>Starter, $40 a month:</b> 3 classes a month, each a 30 minute online class, access to the bots, 25 puzzles a day, and half price on courses.</li>
        <li><b>Master, $70 a month:</b> 3 classes a month: one 1 hour class and two 30 minute classes. You can choose to turn one 30 minute class into a 1 hour class, and you can choose to make one 30 minute class in person. Also access to the bots, unlimited puzzles, and every course included.</li>
        <li><b>Master class:</b> Master members also get a complimentary group master class when the coach holds one. The coach will notify you. It is free and extra, so it can be canceled any time, and <b>if no one signs up or shows up, it is canceled</b>.</li>
        <li>Membership classes are booked on the booking page for a Saturday or Sunday. Classes are counted per calendar month. <b>Classes you do not book in a month do not roll over</b>; that is your choice, not a missed class.</li>
        <li>Membership classes might get canceled. <b>Any classes the coach cancels or declines will be made up.</b></li>
        <li>You can cancel your membership at any time from your account page. It stays active until the end of the month you already paid for, and you will not be charged again.</li>
        <li>Puzzles and bots are only for members with an active membership.</li>
      </ul>

      <h2>5. Courses</h2>
      <ul>
        <li>Anyone with an account can buy a course. Starter members get half price. Master members get every course included while their membership is active.</li>
        <li>A course you buy stays in your account.</li>
      </ul>

      <h2>6. Accounts</h2>
      <ul>
        <li>Give a real name and an email you can read. Keep your password private; you are responsible for what happens on your account.</li>
        <li>Students under 13 need a parent or guardian to create and manage the account.</li>
        <li>We may close an account that is used to cheat, abuse others, or break these terms.</li>
      </ul>

      <h2>7. The free assessment</h2>
      <p>The free skill assessment gives an estimate of your level from puzzles and one game. It is a guide for lessons, not an official rating.</p>

      <h2>8. Payments</h2>
      <p>Payments are processed securely by our payment provider. We never see or store your full card number. Prices are in US dollars and may change; a change never affects a lesson or month you already paid for.</p>

      <h2 id="privacy">9. Privacy</h2>
      <p>We store your name, email, a scrambled (hashed) version of your password, your bookings, membership and course purchases, your puzzle rating and daily puzzle count. If you sign in with Google, we also store the account ID Google gives us, and we only ask Google for your name and email. Payments are handled by Stripe, so we never see or store your card number. Booking emails are sent through Resend. We use all of this only to run your lessons and your account. We do not sell your information or show ads. Ask us any time to see or delete your data.</p>

      <h2>10. Responsibility</h2>
      <p>Lessons, puzzles, bots and courses are for learning and fun. We do our best to keep the site working and classes on schedule, but we cannot promise that every class will happen or that the site will always be available. Our total responsibility for any problem is limited to the amount you paid for the lesson, month or course involved.</p>

      <h2>11. Changes</h2>
      <p>We may update these terms. If we make a big change, we will let members know. Using the site after a change means you accept the new terms.</p>

      <h2>12. Contact</h2>
      <p>Questions about these terms, a booking or a refund? Message the coach through the WhatsApp group.</p>
    </article>` });

console.log("pages written");

page({ file: "404.html", title: "Page not found", desc: "This page does not exist.", body: `
    <section class="app-head" style="text-align:center;padding:60px 0">
      <h1>That square is empty</h1>
      <p class="muted">The page you were looking for is not here. Maybe it moved, or the link has a typo.</p>
      <p style="margin-top:22px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn btn-gold" href="index.html">Home</a><a class="btn btn-ghost" href="book.html">Book a lesson</a><a class="btn btn-ghost" href="puzzles.html">Puzzles</a></p>
    </section>` });

page({ file: "homework.html", title: "Homework", desc: "Puzzles your coach assigned.", board: true, scripts: ["js/engine.js", "js/board.js", "js/homework.js"], body: `
    <div class="trainer" id="trainer">
      <div class="board-col"><div id="hwBoard"></div></div>
      <aside class="side">
        <p class="side-meta" id="hwCount">Homework</p>
        <h2 class="side-title" id="hwTitle">Loading...</h2>
        <p class="muted" id="hwNote"></p>
        <p class="task"><b>Your turn:</b> <span id="hwTask"></span></p>
        <div class="pz-msg" id="hwMsg" role="status" aria-live="polite"></div>
        <div class="side-btns"><button class="btn btn-ghost btn-sm" id="hwSkip">Show the answer</button><button class="btn btn-gold btn-sm" id="hwNext" hidden>Next puzzle</button></div>
        <p class="muted small-note" style="margin-top:12px">Each puzzle counts once, and your answers are saved as you go, so you can stop and come back.</p>
        <a class="btn btn-ghost btn-sm" href="account.html" style="margin-top:10px">Back to my dashboard</a>
      </aside>
    </div>` });
