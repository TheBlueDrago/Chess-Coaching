-- Royal Fork Chess Coaching database (Cloudflare D1)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'none',        -- none | starter | master
  plan_until TEXT,                           -- YYYY-MM-DD, the plan is active through this day
  stripe_customer TEXT,
  stripe_sub TEXT,
  makeup30 INTEGER NOT NULL DEFAULT 0,       -- make-up class credits
  makeup60 INTEGER NOT NULL DEFAULT 0,
  google_sub TEXT,
  puzzle_rating INTEGER NOT NULL DEFAULT 800,  -- members' puzzle rating
  puzzles_solved INTEGER NOT NULL DEFAULT 0,
  puzzles_failed INTEGER NOT NULL DEFAULT 0,
  puzzle_streak INTEGER NOT NULL DEFAULT 0,
  puzzle_best INTEGER NOT NULL DEFAULT 0,
  last_puzzle INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  date TEXT NOT NULL,                        -- YYYY-MM-DD (Central Time)
  time TEXT NOT NULL,                        -- HH:MM
  len INTEGER NOT NULL,                      -- 30 | 60
  mode TEXT NOT NULL,                        -- online | offline
  kind TEXT NOT NULL,                        -- single | member | makeup
  price_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,                      -- unpaid | requested | confirmed | paid | canceled | done
  notes TEXT,
  level TEXT,                                -- the level the student booked at, like Intermediate 2
  reason TEXT,
  pay_ref TEXT,                              -- Stripe payment intent, for refunds
  reminded INTEGER NOT NULL DEFAULT 0,       -- 1 once the 3 hour reminder email went out
  plan TEXT,                                 -- the coach's practice plan after the lesson
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_date ON bookings(date);
CREATE INDEX IF NOT EXISTS bookings_user ON bookings(user_id);
CREATE TABLE IF NOT EXISTS puzzle_log (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS courses_owned (
  user_id INTEGER NOT NULL,
  course TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, course)
);
CREATE TABLE IF NOT EXISTS blocked_days (
  date TEXT PRIMARY KEY,
  reason TEXT
);
CREATE TABLE IF NOT EXISTS login_fails (
  email TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS master_classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  len INTEGER NOT NULL DEFAULT 60,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'planned',    -- planned | canceled | done
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS master_rsvps (
  class_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id, user_id)
);

-- Google sign-in (added 2026-12-07). Older databases: ALTER TABLE users ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_sub);

-- assessment: one a calendar month, saved as you go (state is JSON)
CREATE TABLE IF NOT EXISTS assessments (user_id INTEGER NOT NULL, month TEXT NOT NULL, state TEXT, done INTEGER NOT NULL DEFAULT 0, level TEXT, updated_at TEXT, PRIMARY KEY (user_id, month));
-- course progress kept with the account (JSON: lesson index -> solved puzzle numbers, plus the current lesson)
CREATE TABLE IF NOT EXISTS course_progress (user_id INTEGER NOT NULL, course TEXT NOT NULL, data TEXT, updated_at TEXT, PRIMARY KEY (user_id, course));
-- bookings.level: the level the student booked at (added 2026-12-07)
-- classroom quiz scores, and homework the coach assigns (items = puzzle numbers, progress = {index: true/false})
CREATE TABLE IF NOT EXISTS quiz_results (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, room TEXT, title TEXT, score INTEGER, total INTEGER, at TEXT);
CREATE TABLE IF NOT EXISTS assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT, note TEXT, items TEXT, total INTEGER, score INTEGER DEFAULT 0, progress TEXT, due TEXT, done_at TEXT, created_at TEXT);

-- the coach's own lesson videos (YouTube ids), shown in place of the board video
CREATE TABLE IF NOT EXISTS lesson_videos (
  course TEXT NOT NULL,
  lesson INTEGER NOT NULL,
  yt TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (course, lesson)
);

-- teacher accounts: normal accounts that can run classes and open the coach dashboard.
-- Added only by the owner, straight in the database.
CREATE TABLE IF NOT EXISTS teachers (
  user_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
-- ALTER TABLE bookings ADD COLUMN teacher_id INTEGER;  (applied 2026-12-07)
-- 2026-12-07 two coaches: profiles, own hours/days, own days off, starting password; student + parent details
-- ALTER TABLE teachers ADD COLUMN age INTEGER; bio TEXT; links TEXT; owner INTEGER NOT NULL DEFAULT 0; start_pw INTEGER NOT NULL DEFAULT 1; hours TEXT; days TEXT;
CREATE TABLE IF NOT EXISTS teacher_days_off (teacher_id INTEGER NOT NULL, date TEXT NOT NULL, reason TEXT, PRIMARY KEY (teacher_id, date));
-- ALTER TABLE bookings ADD COLUMN student_name TEXT; student_age INTEGER; parent_name TEXT; parent_phone TEXT;
-- ALTER TABLE users ADD COLUMN age INTEGER;  ALTER TABLE assignments ADD COLUMN teacher_id INTEGER;  (applied 2026-12-07)
-- ALTER TABLE master_classes ADD COLUMN agreed TEXT; ADD COLUMN proposed_by INTEGER;  status can be 'proposed' until every coach agrees (applied 2026-12-07)

-- emailed 6 digit sign-in codes (sign up, log in, teacher log in)
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS email_codes_email ON email_codes (email, purpose);

-- maintenance passes: a browser that entered the ADMIN_KEY at /__owner/vidishistuff (kept until the owner takes them back)
CREATE TABLE IF NOT EXISTS site_passes (
  token TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- ALTER TABLE bookings ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;  lesson reminder email (applied 2026-12-08)
-- ALTER TABLE bookings ADD COLUMN plan TEXT;  coach's practice plan after a lesson (applied 2026-12-08)

-- members vs members: finished games and each account's game rating
-- ALTER TABLE users ADD COLUMN pvp_rating INTEGER NOT NULL DEFAULT 800;
-- ALTER TABLE users ADD COLUMN pvp_off INTEGER NOT NULL DEFAULT 0;  -- a coach turned member games off for this account
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY, white_id INTEGER NOT NULL, black_id INTEGER NOT NULL, white_name TEXT, black_name TEXT,
  tc TEXT, result TEXT, reason TEXT, moves TEXT, white_change INTEGER, black_change INTEGER, ended_at TEXT
);
CREATE INDEX IF NOT EXISTS games_white ON games (white_id, ended_at);
CREATE INDEX IF NOT EXISTS games_black ON games (black_id, ended_at);

-- member games being played right now, so coaches can watch (removed when the game ends)
CREATE TABLE IF NOT EXISTS live_games (id TEXT PRIMARY KEY, white_name TEXT, black_name TEXT, tc TEXT, started_at TEXT, white_id INTEGER, black_id INTEGER);
-- the moves from the classroom's shared board, saved when the coach ends the class (JSON: moves, note), added 2026-12-09
ALTER TABLE bookings ADD COLUMN board TEXT;
-- the coaches' private notes about a student (coach dashboard and classroom only), added 2026-12-09
ALTER TABLE users ADD COLUMN coach_notes TEXT;
-- when the coach pressed End class (cleared if they start it again), so families are not told to join a finished class, added 2026-12-09
ALTER TABLE bookings ADD COLUMN class_ended TEXT;
-- the students who came to a master class, saved when the coach ends it, added 2026-12-09
ALTER TABLE master_classes ADD COLUMN came TEXT;
-- finished games against the bots (last 20 per student), for the coach to go over in a lesson, added 2026-12-09
CREATE TABLE IF NOT EXISTS bot_games (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, bot TEXT, color TEXT, result TEXT, moves TEXT, ended_at TEXT);
CREATE INDEX IF NOT EXISTS bot_games_user ON bot_games (user_id, id);

-- emails that may not sign up or sign in (owner's ban list)
CREATE TABLE IF NOT EXISTS banned_emails (email TEXT PRIMARY KEY, created_at TEXT NOT NULL);
-- deleted accounts kept so the owner can bring them back
CREATE TABLE IF NOT EXISTS archived_accounts (email TEXT NOT NULL, data TEXT NOT NULL, archived_at TEXT NOT NULL);
