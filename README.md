# Chess Coaching

A website for private online chess lessons with an Arena Candidate Master (ACM). It is plain HTML, CSS and JavaScript, with nothing to install or build.

## Pages

- **index.html (home page):**
  - The coach and the ACM title.
  - The free assessment and the 12 levels.
  - What each level works on.
  - Prices: 30 minutes for $15, 1 hour for $25.
  - FAQ.
  - Booking form.
- **assessment.html (free skill assessment):**
  1. 12 puzzles that get harder as you go. Every puzzle is checked by the engine, and mate puzzles accept any move that still forces mate in time.
  2. A full game against a bot.
  3. A result from Beginner 1-3, Intermediate 1-4 or Advanced 1-5. The puzzle results and the game decide it: the result, plus how close each move was to the best move.

## Make it yours

Everything is in `config.js`:

- `name`: the site name.
- `email`: where booking requests go. The booking form opens the visitor's email app.
- `links`: your US Chess (USCF), FIDE, Chess.com and Lichess profiles. Empty links stay hidden. Filled ones appear on the coach card.

## Files

- `engine.js`: the chess rules, the bot and the mate finder. It passes the standard perft move-count tests.
- `assess.js` and `assess.css`: the assessment.
- `app.js` and `styles.css`: the home page.

Published with GitHub Pages from the `main` branch.
