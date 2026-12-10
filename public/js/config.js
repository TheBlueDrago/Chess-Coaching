// Site settings shown on the pages. (Prices and plans are enforced by the server in src/worker.js.)
window.SITE = {
  name: "Royal Fork Chess Coaching",
  // Profile links. Any left empty stay hidden.
  links: {
    uscf: "https://ratings.uschess.org/player/32322633", // US Chess profile
    fide: "https://ratings.fide.com/profile/174094228", // FIDE profile
    chesscom: "",  // Chess.com profile
    lichess: "",   // Lichess profile
  },
  // WhatsApp group for in-person (offline) lessons. Leave empty until you have the link.
  whatsapp: "https://chat.whatsapp.com/JWLwIqFKwJz2TcG5Ee0gVE",
};

// The 12 levels, lowest first.
window.LEVELS = [
  "Beginner 1", "Beginner 2", "Beginner 3",
  "Intermediate 1", "Intermediate 2", "Intermediate 3", "Intermediate 4",
  "Advanced 1", "Advanced 2", "Advanced 3", "Advanced 4", "Advanced 5",
];
