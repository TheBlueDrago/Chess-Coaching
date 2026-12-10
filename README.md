# Royal Fork Chess Coaching

Chess lessons with an Arena Candidate Master (ACM), online or in person, on Saturdays and Sundays.

Live at **https://royalefork.thebluedragonstriker.workers.dev**. It runs on the Cloudflare Worker `royalefork` with a D1 database, all on the free plan. The old address (Worker `royal-fork-coaching`, in `redirect/`) forwards to the new one.

## What's in it

- **Home page:**
  - The coach and the ACM title.
  - The free assessment.
  - Lesson prices: online $15 for 30 minutes and $25 for 1 hour; in person $25 and $45.
  - Memberships, policies and FAQ.
- **Free assessment** (`assessment.html`): 12 engine-checked puzzles and a game against a bot. The result is a level from Beginner 1 to Advanced 5.
- **Accounts:** sign up, log in (email or Google) and an account page. Passwords are hashed with PBKDF2, and sessions use HttpOnly cookies.
- **Booking** (`book.html`):
  - Free 30 minute or 1 hour times on Saturdays and Sundays, online or in person, in Central Time.
  - Lesson hours are set by `HOURS` in `wrangler.toml`. Bookings need 36 hours' notice.
  - Every booking is a request. The coach is emailed (when email is on) and accepts or declines it.
  - Single lessons are paid on the account page after they are accepted, at least 24 hours before the lesson. A cron every 30 minutes cancels lessons that are not paid by then.
  - The in-person address is never on the site; it is shared in the WhatsApp chat.
- **Memberships**, billed monthly:
  - **Starter, $40:** 3 classes a month (30 minutes, online), bots, 25 puzzles a day, and half price on courses.
  - **Master, $70:** 3 classes a month (one 1 hour, two 30 minutes). One 30 minute class can be turned into 1 hour, and one 30 minute class can be in person. It also includes bots, unlimited puzzles, every course and the complimentary master class.
  - If the coach declines or cancels a class, the member gets a make-up class. Classes a member does not book do not roll over.
  - **Master classes:** the coach announces a group class; Master members RSVP on their account page. If nobody RSVPs, it is canceled 1 hour before.
- **Puzzles** (`puzzles.html`) and **bots** (`play.html`, five strengths): members only.
- **Courses** (`courses.html`):
  - Tactics Toolkit and Openings Made Simple.
  - Anyone with an account can buy them. Starter pays half price, and Master gets them included.
- **Terms of Service** (`terms.html`): cancellations, refunds, memberships and privacy.
- **Coach tools** (`admin.html`):
  - Accept or decline booking requests, mark lessons paid or done, cancel lessons.
  - Announce and cancel master classes and see who is coming.
  - Cancel a whole day; members get make-up classes and paid lessons are refunded.
  - Set memberships by hand, add make-up credits and give courses.

## Setup for the owner

```
npx wrangler secret put ADMIN_KEY             # your password for admin.html
npx wrangler secret put STRIPE_SECRET_KEY     # turns on card payments
npx wrangler secret put STRIPE_WEBHOOK_SECRET # from a Stripe webhook to /api/stripe/webhook
npx wrangler secret put RESEND_API_KEY        # turns on emails (free Resend account)
npx wrangler secret put COACH_EMAIL           # where new booking emails go
npx wrangler secret put MAIL_FROM             # optional: a sender on your own verified domain
npx wrangler secret put GOOGLE_CLIENT_ID      # Google sign-in (see below)
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put TURN_KEY_ID           # optional: video for students on strict networks
npx wrangler secret put TURN_KEY_API_TOKEN    # (a free Cloudflare Realtime TURN key)
```

The online classroom (class.html) needs `ADMIN_KEY`: the Start class buttons in the coach tools make a coach link from it. Students can join only after you start the class, from 15 minutes before it until 30 minutes after it ends. Video goes straight between browsers; without TURN keys a few students on school or work networks may not connect.

Board tools for the coach in class:
- Positions: common openings, endgames and tactics, ready to show.
- Set position: paste a FEN, or the moves of a game (PGN). A game starts at move 1; Back and Forward (or the arrow keys) step through it.
- The lesson panel shows the family's note (families can add or edit it on their account until the class starts), the board from last time (one click loads it), the last plan, the coaches' private notes (editable) and the student's recent member and bot games (one click puts a game on the board), and saves this lesson's practice plan.
- Who can move: only the coach, everyone, or one student, with any pieces or only White or only Black (to play a position out against the coach). The server checks every student move.
- The move list under the board is the same for everyone; click it to copy. When the coach ends the class, the moves are kept with the lesson, on the student's dashboard and in the coach's student panel.
- Students who try moves can press Show the coach: the line goes in the chat, and the coach gets a Load it link that puts it on the class board.
- Arrows and circles: right-drag from one square to another for an arrow, right-click a square for a circle (again to remove). On a tablet, press Arrow and tap two squares. Everyone sees them; they clear when the position changes.
- Students have Try moves: their own copy of the board to test ideas (only they see it), then Back to the class board.
- After the class: Write the practice plan and Give homework.

Google sign-in uses this site's own Google app and its own accounts, separate from Nebulux. In Google Cloud Console, create an OAuth client (type Web application) with the authorized redirect URI `https://royalfork.thebluedragonstriker.workers.dev/api/auth/google/callback` (the site is at royalfork.thebluedragonstriker.workers.dev, served by the alias/ Worker; royalefork still works and sends Google sign-in to royalfork), then add its ID and secret above. The Google buttons stay hidden until both are set. On the OAuth consent screen, set Publishing status to "In production"; while it says "Testing", only the test users listed there can sign in. Local test: `node tools/google-test.cjs http://localhost:8799` (needs the stand-in Google values in `.dev.vars`, listed at the top of the script).

The Stripe webhook needs these events: `checkout.session.completed`, `invoice.paid` and `customer.subscription.deleted`.

Until Stripe is set up:

- Students cannot pay online; mark single lessons paid by hand in the coach tools.
- You switch memberships on by hand in the coach tools.

Until Resend is set up, no emails go out: check the coach tools for new requests. Once RESEND_API_KEY is set, sign up, log in and teacher log in also need a 6 digit code sent to the email (set MAIL_FROM on a domain verified in Resend, or codes only reach the Resend account's own email).

Other settings in `public/js/config.js`:

- `links`: USCF, FIDE, Chess.com and Lichess profiles. Empty links stay hidden.
- `whatsapp`: the in-person lessons group link.

## Develop

- `npx wrangler dev`: runs the site locally.
- `node tools/test-all.cjs`: runs every test below that works against the normal local server (`npx wrangler dev --port 8799 --var MAINTENANCE:0`) and sums up. It clears the local schedule first.
- `node tools/api-test.cjs http://localhost:8787 <ADMIN_KEY>`: end-to-end checks, including saving.
- `node tools/coaches-test.cjs http://localhost:8787`: two coaches (teacher password sign-in, own classes, own times and days off, student + parent details, master classes both coaches agree on). Needs TEACHER_START_PASSWORD=local-start-pass-123 in .dev.vars.
- `node tools/book-ui-test.cjs http://localhost:8799`: the booking page in a headless, muted browser (pick a coach, day and time, student and parent details, under-6 refused).
- `node tools/phone-check.cjs http://localhost:8799 [outDir]`: every page at 390 px phone width, signed out and signed in (a throwaway local account); fails a page that scrolls sideways, saves screenshots to outDir.
- `node tools/plan-test.cjs http://localhost:8799`: a student's next lesson shows the practice plan from their last lesson on the coach page.
- `node tools/delete-test.cjs http://localhost:8799`: Delete my account (wrong password, upcoming lesson blocks it, then everything is removed).
- `node tools/versus-test.cjs http://localhost:8799`: members vs members on the server: lobby, challenges, a checkmate with rating change, rematch, invite link, refused moves, draw offers, resign, and the coach switch that turns member games off.
- `node tools/versus-ui-test.cjs http://localhost:8799`: the versus page in headless Edge with two members (desktop + 390 px phone): challenge and No thanks, the lobby, clicking moves, clocks, preset messages, resign, review.
- `node tools/versus-clock-test.mjs`: the clock rules with a fake clock (no server): no first move, increment, losing on time, a lone king draws.
- `node tools/class-end-test.cjs http://localhost:8799`: the classroom in a headless, muted browser with a fake camera: the coach joins, sees the lesson panel (notes, homework, bot games), saves a plan and private notes, loads Positions and a pasted game, steps through it, ends the class (the board moves are kept), and is offered Write the practice plan and Give homework.
- `node tools/plan-ui-test.cjs http://localhost:8799`: the practice plan in a headless, muted browser at phone width: write it with quick lines, mark done, the family sees it.
- `node tools/maint-test.cjs http://localhost:8797`: maintenance mode (start the server with plain `npx wrangler dev --port 8797`). The other tests need the site open: add `--var MAINTENANCE:0` when starting their server.
- `node tools/code-test.cjs http://localhost:8798`: emailed sign-in codes for sign up, log in and teacher log in. Start the server with `npx wrangler dev --port 8798 --var TEST_EMAIL_CODE:246810` (never set TEST_EMAIL_CODE on the live site).
- `node tools/class-test.cjs http://localhost:8787 <ADMIN_KEY>`: classroom, co-hosts, breakout rooms, quizzes and homework.
- `node tools/video-test.cjs ...`: real video between two headless browsers (muted, fake cameras).
- `node tools/make-pages.cjs --force`: old page builder. Out of date since 2026-12-08 (the pages were edited by hand after), so it stops without --force; edit the pages in public/ directly.
- `node tools/genpuzzles.cjs`: grows the members' puzzle bank.
- `npx wrangler deploy`: publishes the site.
