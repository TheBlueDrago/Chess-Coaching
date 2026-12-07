# Royal Fork Coaching

Chess lessons with an Arena Candidate Master (ACM), online or in person, on Saturdays and Sundays.

Live at **https://royal-fork-coaching.thebluedragonstriker.workers.dev**. It runs on a Cloudflare Worker with a D1 database, all on the free plan.

## What's in it

- **Home page:**
  - The coach and the ACM title.
  - The free assessment.
  - Lesson prices: online $15 for 30 minutes and $25 for 1 hour; in person $25 and $45.
  - Memberships, policies and FAQ.
- **Free assessment** (`assessment.html`): 12 engine-checked puzzles and a game against a bot. The result is a level from Beginner 1 to Advanced 5.
- **Accounts:** sign up, log in and an account page. Passwords are hashed with PBKDF2, and sessions use HttpOnly cookies.
- **Booking** (`book.html`):
  - Free 30 minute or 1 hour times on Saturdays and Sundays, online or in person, in Central Time.
  - Lesson hours are set by `HOURS` in `wrangler.toml`.
- **Memberships**, billed monthly:
  - **Starter, $40:** one 30 minute online class a week, bots, 25 puzzles a day, and half price on courses.
  - **Master, $70:** one 1 hour class and two 30 minute classes a week, and one 30 minute class can be in person. It also includes bots, unlimited puzzles and every course.
  - If the coach cancels a class, the member gets a make-up class.
- **Puzzles** (`puzzles.html`) and **bots** (`play.html`, five strengths): members only.
- **Courses** (`courses.html`):
  - Tactics Toolkit and Openings Made Simple.
  - Anyone with an account can buy them. Starter pays half price, and Master gets them included.
- **Terms of Service** (`terms.html`): cancellations, refunds, memberships and privacy.
- **Coach tools** (`admin.html`):
  - Confirm, cancel and complete lessons.
  - Cancel a whole day; members get make-up classes and paid lessons are refunded.
  - Set memberships by hand, add make-up credits and give courses.

## Setup for the owner

```
npx wrangler secret put ADMIN_KEY             # your password for admin.html
npx wrangler secret put STRIPE_SECRET_KEY     # turns on card payments
npx wrangler secret put STRIPE_WEBHOOK_SECRET # from a Stripe webhook to /api/stripe/webhook
```

The Stripe webhook needs these events: `checkout.session.completed`, `invoice.paid` and `customer.subscription.deleted`.

Until Stripe is set up:

- Single lessons come in as requests.
- You switch memberships on by hand in the coach tools.

Other settings in `public/js/config.js`:

- `links`: USCF, FIDE, Chess.com and Lichess profiles. Empty links stay hidden.
- `whatsapp`: the in-person lessons group link.

## Develop

- `npx wrangler dev`: runs the site locally.
- `node tools/api-test.cjs http://localhost:8787 <ADMIN_KEY>`: 40 end-to-end checks.
- `node tools/make-pages.cjs`: rebuilds the app pages.
- `node tools/genpuzzles.cjs`: grows the members' puzzle bank.
- `npx wrangler deploy`: publishes the site.
