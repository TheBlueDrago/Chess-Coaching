// Practice drills for the Tactics Toolkit, keyed by lesson title. Checked by tools/check-drills.cjs.
// task "Checkmate in N" => mate puzzle; otherwise the engine must agree the first move wins clearly.
module.exports = {
  "The back rank": [
    { fen: "2r3k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1", task: "White to move. Checkmate in one." },
    { fen: "r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1", task: "White to move. Checkmate in two." },
    { fen: "3r2k1/5ppp/8/8/8/8/1q3PPP/3R2K1 b - - 0 1", task: "Black to move. Checkmate in one." },
  ],
  "The weak f7 square": [
    { fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1", task: "White to move. Checkmate in one." },
    { fen: "rnb1k1nr/pppp1ppp/5q2/2b1p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 0 1", task: "Black to move. Checkmate in one." },
  ],
  "Knight forks": [
    { fen: "4k3/1q6/8/5r2/4N3/8/8/4K3 w - - 0 1", task: "White to move and win the queen." },
    { fen: "4k3/3q4/8/7N/8/8/8/4K3 w - - 0 1", task: "White to move and win the queen." },
    { fen: "4k3/8/2n1b3/8/3PP3/8/8/4K3 w - - 0 1", task: "White to move and win a piece with a pawn fork." },
  ],
  "Pins": [
    { fen: "4k3/1p6/2n5/8/B2P4/8/8/4K3 w - - 0 1", task: "White to move and win the pinned knight." },
    { fen: "4k3/8/5p2/4n3/8/8/3P4/4R1K1 w - - 0 1", task: "White to move and win the pinned knight." },
  ],
  "Skewers": [
    { fen: "8/8/8/q2k4/8/8/8/6KR w - - 0 1", task: "White to move and win the queen." },
    { fen: "7r/p7/8/4k3/8/8/7P/2B3K1 w - - 0 1", task: "White to move and win the rook." },
  ],
  "Discovered attacks": [
    { fen: "4k3/8/8/1q6/8/8/4N3/4R1K1 w - - 0 1", task: "White to move and win the queen." },
  ],
  "Smothered mate": [
    { fen: "r5rk/6pp/7N/8/8/8/8/6K1 w - - 0 1", task: "White to move. Checkmate in one." },
    { fen: "6k1/8/8/8/4n3/8/6PP/6RK b - - 0 1", task: "Black to move. Checkmate in one." },
  ],
};
