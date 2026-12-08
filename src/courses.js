import DRILLS from "./drills.json";
import ENDGAMES from "./endgames.json";
// Course content. Served only to members who own the course (or have Master).
// Lesson types:
//   "puzzle":  fen + answers (accepted first moves, from-to) + line (main line to show after)
//   "opening": moves in SAN with notes keyed by move number (1-based ply)
export const COURSES = [
  {
    id: "tactics",
    title: "Tactics Toolkit",
    desc: "The patterns that win games: back rank mates, forks, pins, skewers, discovered attacks, smothered mates and sacrifices. Each lesson explains the idea, shows an example, then gives you practice puzzles to solve yourself. It ends with a mixed final test.",
    lessons: [
      { type: "puzzle", title: "The back rank", fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", answers: ["a1a8"], line: ["a1a8"],
        text: "<p>A king that castled and never moved its pawns has no escape square. If a rook or queen reaches its back rank, it is checkmate.</p><p>Always ask: can my opponent's king get out? And give your own king a 'window' (like h3 or g3) when you have time.</p>",
        task: "White to move. Checkmate in one." },
      { type: "puzzle", title: "The weak f7 square", fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", answers: ["h5f7"], line: ["h5f7"],
        text: "<p>At the start of the game, f7 (and f2 for White) is guarded only by the king. A queen and bishop aimed at it can end the game fast.</p><p>When you play Black, a simple ...Qe7 or ...g6 at the right moment stops this attack.</p>",
        task: "White to move. Checkmate in one." },
      { type: "puzzle", title: "Knight forks", fen: "r3k3/8/8/1N6/8/8/8/6K1 w - - 0 1", answers: ["b5c7"], line: ["b5c7", "e8e7", "c7a8"],
        text: "<p>A fork is one piece attacking two at once. Knights are the best forkers because they jump and attack in a pattern other pieces cannot block.</p><p>Look for squares where a knight would check the king and hit a rook or queen at the same time.</p>",
        task: "White to move and win the rook." },
      { type: "puzzle", title: "Pins", fen: "4k3/pp4pp/3p4/4n3/8/8/5PPP/4R1K1 w - - 0 1", answers: ["f2f4"], line: ["f2f4"],
        text: "<p>A pinned piece cannot move without exposing something more valuable behind it. Here the knight on e5 cannot move because the king is behind it on the e-file.</p><p>The best way to use a pin: attack the pinned piece again, ideally with a pawn.</p>",
        task: "White to move and win the knight." },
      { type: "puzzle", title: "Skewers", fen: "8/1q6/8/8/4k3/7B/8/7K w - - 0 1", answers: ["h3g2"], line: ["h3g2", "e4e5", "g2b7"],
        text: "<p>A skewer is a pin in reverse: the more valuable piece is in front. When it moves out of the attack, the piece behind it falls.</p><p>Kings and queens on the same line as each other are a skewer waiting to happen.</p>",
        task: "White to move and win the queen." },
      { type: "puzzle", title: "Discovered attacks", fen: "4k3/pp3ppp/8/7q/4B3/8/5PPP/4R1K1 w - - 0 1", answers: ["e4g6", "e4f3"], line: ["e4g6"],
        text: "<p>When a piece moves out of the way of another, it can 'discover' an attack. If the uncovered attack is a check, the moving piece can go anywhere and attack something else for free.</p><p>Here the bishop blocks the rook's line to the king. Move it with a threat!</p>",
        task: "White to move and win the queen." },
      { type: "puzzle", title: "Smothered mate", fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", answers: ["g5f7"], line: ["g5f7"],
        text: "<p>When a king is surrounded by its own pieces, a single knight check can be checkmate. This is called a smothered mate.</p>",
        task: "White to move. Checkmate in one." },
      { type: "puzzle", title: "The queen sacrifice", fen: "r6k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1", answers: ["c4g8"], line: ["c4g8", "a8g8", "h6f7"],
        text: "<p>Sometimes the best move gives away your strongest piece. Here the queen forces the rook onto g8, blocking the king in, and the knight finishes with a smothered mate.</p><p>Ask: if my opponent had to capture, where would their pieces end up?</p>",
        task: "White to move. Checkmate in two." },
      { type: "puzzle", title: "Crisscross bishops", fen: "2kr4/pp1n4/2n5/8/5B2/5Q2/4BPPP/6K1 w - - 0 1", answers: ["f3c6"], line: ["f3c6", "b7c6", "e2a6"],
        text: "<p>Two bishops working on crossing diagonals can mate a king that castled queenside. The queen sacrifice opens the b7 square for the final bishop move.</p>",
        task: "White to move. Checkmate in two." },
      { type: "puzzle", title: "Rook lift attack", fen: "5rk1/5p1p/1q4p1/7Q/8/3R4/1B3PPP/6K1 w - - 0 1", answers: ["h5h7"], line: ["h5h7", "g8h7", "d3h3", "h7g8", "h3h8"],
        text: "<p>A rook that 'lifts' to the third rank can swing to the h-file in one move. Combined with a bishop on the long diagonal, the king has nowhere to hide.</p><p>Calculate the whole line before you sacrifice: every move here is a check.</p>",
        task: "White to move. Checkmate in three." },
      { type: "puzzle", title: "Final test: mixed tactics", fen: "8/5p1k/K5pP/6P1/5n2/3p4/8/8 b - - 1 61", answers: ["d3d2"], line: ["d3d2"],
        text: "<p>Real games don't tell you which tactic is coming. These positions come from games our chess engine played against itself, and the engine checked every answer. Some are forks, some are pins, some are checkmates.</p><p>Use the routine: look at every check, every capture and every threat, for both sides, before you move.</p>",
        task: "Black to move and win material." },
    ],
  },
  {
    id: "openings",
    title: "Openings Made Simple",
    desc: "The ideas behind 13 popular openings for White and Black, plus 3 traps every player should know. Step through each line with a note on what every key move is for, read the plans that follow, then quiz yourself by playing the line from memory.",
    lessons: [
      { type: "opening", title: "Opening principles", moves: "e4 e5 Nf3 Nc6 Bc4 Bc5",
        text: "<p>Three rules win most openings: control the center, develop your knights and bishops, and castle early. Every move in this short line does at least one of those.</p>",
        notes: { 1: "Takes the center and opens lines for the queen and bishop.", 2: "Black answers in the center too.", 3: "Develops a knight and attacks e5.", 4: "Develops and defends e5.", 5: "The bishop aims at f7, the weakest square in Black's camp.", 6: "Black copies the idea, aiming at f2." } },
      { type: "opening", title: "The Italian Game", moves: "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O",
        text: "<p>A calm, classical opening. White builds slowly with c3 and d3, castles, and later plans d4 or a kingside attack.</p>",
        notes: { 7: "Prepares d4 to build a big center, and takes the b4 and d4 squares from Black's pieces.", 8: "Develops and attacks e4.", 9: "Solidly defends e4. White keeps d4 for later.", 11: "Both sides castle. Now the middlegame begins." } },
      { type: "opening", title: "The Ruy Lopez", moves: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O",
        text: "<p>One of the oldest and richest openings. The bishop on b5 puts pressure on the knight that defends e5, and White aims for d4 with lasting central pressure.</p>",
        notes: { 5: "Attacks the defender of e5.", 6: "Asks the bishop what it wants.", 7: "Keeps the pin and the pressure.", 9: "Castling first. The e4 pawn is not really hanging yet.", 11: "Protects e4 and gets the rook to the center.", 12: "Gains space and chases the bishop.", 15: "Prepares d4 and gives the bishop a retreat to c2." } },
      { type: "opening", title: "The Queen's Gambit", moves: "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6",
        text: "<p>White offers a pawn to pull Black's d-pawn away from the center. In the Declined line, Black keeps the pawn on d5 with e6 and plays a solid game.</p>",
        notes: { 3: "The gambit: if Black takes, White gets a strong center.", 4: "Declines and keeps the d5 strongpoint.", 7: "Pins the knight to the queen and adds pressure on d5.", 12: "Asks the bishop to decide: keep the pin or trade." } },
      { type: "opening", title: "The London System", moves: "d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O",
        text: "<p>A setup you can play against almost anything. The bishop goes to f4 before e3, and White builds a solid pyramid of pawns on c3, d4 and e3.</p>",
        notes: { 3: "The key move: the bishop gets out before e3 locks it in.", 7: "Supports d4 and keeps the structure solid.", 9: "This knight goes to d2 so the other can go to f3.", 13: "Keeps the good bishop instead of trading it." } },
      { type: "opening", title: "The Sicilian Defense", moves: "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6",
        text: "<p>Black's most fighting answer to 1.e4. Black trades a wing pawn for White's center pawn and gets an extra central pawn and an open c-file.</p>",
        notes: { 2: "Fights for d4 from the side instead of copying White.", 6: "Trades the c-pawn for White's d-pawn.", 8: "Develops with tempo, attacking e4.", 10: "The famous Najdorf: a small move that controls b5 and prepares ...e5 or ...b5." } },
      { type: "opening", title: "The French Defense", moves: "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7",
        text: "<p>A solid defense where Black challenges the center with ...d5. The pawn chain that follows decides the plans: White attacks on the kingside, Black on the queenside.</p>",
        notes: { 2: "Prepares ...d5 with a pawn ready to recapture.", 4: "Challenges e4 right away.", 9: "White gains space and chases the knight.", 10: "Black will hit back at the chain with ...c5 and ...f6." } },
      { type: "opening", title: "The Caro-Kann Defense", moves: "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6",
        text: "<p>Like the French, but Black's light-squared bishop gets out before ...e6. A reliable defense with a very solid pawn structure.</p>",
        notes: { 2: "Prepares ...d5 without blocking the bishop.", 8: "The bishop gets out before ...e6.", 9: "Attacks the bishop.", 10: "The bishop is safe on g6 and very hard to trade off." } },
      { type: "opening", title: "The Scotch Game", moves: "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7",
        text: "<p>White opens the center at once with 3.d4. The game becomes open and active, which is great practice for players who like quick development.</p><p><b>Plans:</b> White develops fast and uses the half-open d-file. Black attacks the d4 knight with pieces to get counterplay.</p>",
        notes: { 5: "Strikes the center straight away instead of Bc4 or Bb5.", 6: "Black takes; holding e5 is hard.", 7: "The knight recaptures in the center.", 8: "Black develops with a direct hit on the d4 knight.", 9: "Defends the knight and develops.", 10: "Adds a third attacker on d4.", 11: "The pawn backs up the knight, so d4 is safe.", 12: "Black develops and keeps the queen's diagonal open." } },
      { type: "opening", title: "The Scandinavian Defense", moves: "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6",
        text: "<p>Black challenges e4 on move one. The queen comes out early, but after ...Qa5 it is safe and Black gets an easy, solid setup.</p><p><b>Plans:</b> Black develops the light-squared bishop to f5 before ...e6, then castles. White uses the time gained against the queen to develop quickly.</p>",
        notes: { 2: "Hits e4 immediately.", 4: "The queen recaptures. It will be chased, so it must find a safe square.", 5: "Develops with tempo on the queen.", 6: "On a5 the queen pins the c3 knight and is hard to attack.", 8: "Develops and controls e4.", 10: "The bishop gets outside the pawn chain before ...e6.", 12: "A solid triangle of pawns. Black castles next." } },
      { type: "opening", title: "The King's Indian Defense", moves: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7",
        text: "<p>Black lets White build a big center, then attacks it. It is a fighting choice for players who like attacking the king.</p><p><b>Plans:</b> After d5, White attacks on the queenside with c5. Black answers with ...Nd7 and ...f5, storming the kingside.</p>",
        notes: { 2: "Controls e4 and keeps options open.", 4: "Prepares the fianchetto: the bishop will watch the long diagonal.", 7: "White takes the whole center.", 8: "A small but sturdy pawn, ready for ...e5.", 10: "Castle first, fight later.", 12: "The key break: Black hits the center.", 15: "White closes the center. Now each side attacks on its own wing.", 16: "The knight heads toward the kingside to support ...f5." } },
      { type: "opening", title: "The Slav Defense", moves: "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4",
        text: "<p>Black defends the d5 pawn with ...c6, keeping the light-squared bishop free. It is one of the most trusted answers to the Queen's Gambit.</p><p><b>Plans:</b> Black develops the bishop to f5 or g4, then plays ...e6 and castles. White aims for e4 to take the center.</p>",
        notes: { 4: "Defends d5 without blocking the c8 bishop.", 8: "Black takes the pawn and hopes to keep it with ...b5.", 9: "Stops ...b5, so the pawn can be won back.", 10: "The bishop gets out before ...e6, the main idea of the Slav.", 13: "White wins the pawn back.", 14: "The bishop pins the knight and Black gets ready to castle." } },
      { type: "opening", title: "The English Opening", moves: "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6",
        text: "<p>White starts on the side with 1.c4 and controls d5 from a distance. It often feels like a Sicilian with the colors reversed, with an extra move for White.</p><p><b>Plans:</b> The bishop on g2 presses the long diagonal and the queenside. White often plays a3 and b4 to gain space.</p>",
        notes: { 1: "Controls d5 and keeps the center flexible.", 2: "Black takes the center.", 5: "Prepares Bg2, aiming down the long diagonal.", 6: "Black grabs space.", 8: "The knight recaptures, but it can be chased.", 9: "The bishop now hits the knight and the b7 pawn.", 10: "The knight steps away from the bishop's line.", 12: "Both sides finish developing; a rich middlegame follows." } },
      { type: "opening", title: "Trap to know: Legal's mate", moves: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#",
        text: "<p>A famous trap where White gives up the queen and still mates in two moves. It punishes a pin that is not really a pin.</p><p>Lesson: before you grab a queen, check what your opponent gets in return. Black's best is 5...dxe5 6.Qxg4, losing only a pawn.</p>",
        notes: { 6: "Pins the f3 knight to the queen... or does it?", 9: "White ignores the pin and takes on e5.", 10: "Black takes the queen. Greedy!", 11: "Check, and the king has only one square.", 12: "Forced.", 13: "Checkmate with three minor pieces." } },
      { type: "opening", title: "Trap to know: stopping Scholar's mate", moves: "e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Qb3 Qe7",
        text: "<p>Beginners lose many games to an early queen and bishop attack on f7. Here is how Black stops it calmly, then gains time by hitting the queen.</p><p>Remember: block the attack with a developing move, then attack the queen with your pieces.</p>",
        notes: { 3: "The queen comes out early, eyeing f7 and e5.", 4: "Defends e5 and develops.", 5: "Threatens Qxf7 checkmate.", 6: "Blocks the queen's path to f7 and gains time.", 7: "A new threat on f7.", 8: "Blocks again and develops. The knight also hits e4.", 9: "One more try at f7.", 10: "f7 is now guarded twice. Black will chase the queen with ...Nd4 soon." } },
      { type: "opening", title: "Trap to know: the Fried Liver", moves: "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3",
        text: "<p>A wild attack every player should recognize. After ...Nxd5, White sacrifices a knight on f7 and drags Black's king into the center.</p><p>As Black, avoid it with 5...Na5 instead of 5...Nxd5.</p>",
        notes: { 7: "Attacks f7 twice.", 10: "The natural recapture, and the mistake.", 11: "The sacrifice: the king must come forward.", 13: "Check, and the d5 knight is pinned.", 15: "More pressure on the pinned knight. Black's king is in real danger." } },
    ],
  },
];

// Endgame Essentials: every position comes from tools/endgames.cjs, which keeps only positions the engine
// proves are mate in exactly the number of moves the task says.
const EG_TEXT = {
  "Queen mate in one": "<p>A queen cannot checkmate a lone king by herself. She needs her own king's help. The pattern: push the enemy king to the edge of the board, bring your king close, then the queen gives check on the edge, or right next to the enemy king where your king protects her.</p><p>Before every queen move, ask: does the enemy king still have a legal move? If it has no move and is not in check, it is stalemate, and the game is a draw.</p>",
  "Queen mate in two": "<p>Often the mate is not there yet. First make one quiet move: bring your king closer, or place the queen so the enemy king is boxed in. Then mate on the next move.</p><p>After every quiet move, check for stalemate again. Most lost wins in these endings are stalemates.</p>",
  "Rook mate in one": "<p>A rook also mates on the edge, but it needs the king even more. Your king takes away the squares in front of the enemy king, usually by standing straight across from it with one square in between. Then the rook checks along the edge.</p><p>The rook is a long-range piece: give the check from far away, so the enemy king cannot attack it.</p>",
  "Rook mate in two": "<p>When the kings are not lined up yet, a rook check only chases the king around. Instead, make a move that leaves the enemy king no good choice: a king move that takes away squares, or a rook move that cuts the king off. Then mate.</p><p>A useful habit: if a check does not take squares away from the king, look for a quiet move instead.</p>",
  "Two rooks: the ladder": "<p>Two rooks do not need the king at all. They work like a ladder: one rook guards a line so the enemy king cannot step back, and the other rook gives check on the next line. Step by step, the king is pushed to the edge and mated.</p><p>Keep both rooks far away from the enemy king, so it can never attack one of them.</p>",
  "Queen and rook together": "<p>A queen and a rook mate very quickly together. One of them cuts the king off, the other gives check on the edge. It is the ladder idea again, with a stronger piece.</p><p>As always, look at every check first, then at quiet moves that take away squares.</p>",
  "Final test: mate the lone king": "<p>Six positions, all mixed: queen, rook and two rooks. Each one is checkmate in two. There are no hints this time about which piece moves first, so use what you learned: take squares away, watch out for stalemate, then mate.</p>",
};
COURSES.push({
  id: "endgames",
  title: "Endgame Essentials",
  desc: "How to checkmate a lone king with a queen, a rook, two rooks, or a queen and rook, without falling into stalemate. Each lesson explains the method, then gives you positions to finish yourself, and it ends with a mixed final test. Every position was checked by our chess engine.",
  lessons: Object.entries(ENDGAMES).map(([title, items]) => ({ type: "puzzle", title, ...items[0], text: EG_TEXT[title], drills: items.slice(1) })),
});

// practice drills (checked by tools/check-drills.cjs) hang off the lesson with the same title
for (const course of COURSES) for (const l of course.lessons) if (DRILLS[l.title]) l.drills = DRILLS[l.title];

// every lesson gets its idea questions (the page adds "find the move" questions on the board)
import { QUIZ } from "./course-quiz.js";
for (const course of COURSES) for (const l of course.lessons) l.quiz = QUIZ[l.title] || [];
