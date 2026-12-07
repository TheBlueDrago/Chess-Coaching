# Chess Coaching

A website for private chess lessons. It is plain HTML, CSS and JavaScript with nothing to install or build.

## What's on the page

- **Hero:** a short pitch and a free-first-lesson button.
- **How it works:** the three steps of coaching.
- **Programs:** four levels: First Moves, Improver, Club Player and Tournament.
- **Puzzle trainer:** six interactive puzzles. Click or tap a piece, then a square. It has hints, a reset button and a score.
- **Find your level:** a four-question quiz that suggests a program.
- **Pricing:** lesson packs. Clicking Choose fills in the booking form.
- **What you will learn, and FAQ.**
- **Booking form:** opens the visitor's email app with the request already written.

## Make it yours

1. In `app.js`, set `CONFIG.email` to the address that should get booking requests.
2. In `index.html`, change the prices, levels and FAQ answers to match your coaching.
3. To add a puzzle, add an entry to `PUZZLES` in `app.js`. Each entry has:
   - a FEN position;
   - the solution moves in from-to form, like `"e2e4"`. White plays the 1st, 3rd and later moves, and the board plays Black's replies.

## Run it

Open `index.html` in a browser, or serve the folder with any static host. The site is published with GitHub Pages from the `main` branch.
