// Idea questions for every lesson quiz, keyed by lesson title. The course page adds "find the move"
// questions on the board from the lesson's own positions, so these only check the idea.
//   q: question, a: choices, ok: index of the right choice, why: shown after answering
export const QUIZ = {
  // ----- Tactics Toolkit -----
  "The back rank": [
    { q: "Why is a king on g8 with pawns on f7, g7 and h7 in danger?", a: ["It has no escape square if a rook or queen reaches the 8th rank", "Pawns in front of the king are always weak", "The king is too far from the center", "It cannot castle any more"], ok: 0, why: "The pawns that shelter the king also trap it. A check on the back rank can be mate." },
    { q: "What is a simple way to protect your own king from back rank mates?", a: ["Make a 'window' with a move like h3 when you have time", "Move the king to the center", "Trade all your rooks", "Never castle"], ok: 0, why: "A pawn move such as h3 (or ...h6) gives the king an escape square." },
  ],
  "The weak f7 square": [
    { q: "At the start of the game, which piece alone guards f7?", a: ["The king", "The queen", "The g8 knight", "The f8 bishop"], ok: 0, why: "Only the king defends f7 (f2 for White), so it is the weakest square early on." },
    { q: "Which two White pieces team up in the quick attack on f7?", a: ["Queen and bishop", "Two rooks", "Knight and king", "Rook and pawn"], ok: 0, why: "A queen on h5 or f3 with a bishop on c4 both aim at f7." },
  ],
  "Knight forks": [
    { q: "What is a fork?", a: ["One piece attacking two or more pieces at once", "Two pieces attacking one piece", "A piece stuck in front of the king", "Trading a piece for a pawn"], ok: 0, why: "A fork hits two targets, and the opponent can usually save only one." },
    { q: "Why are knights such good forkers?", a: ["They jump, and their attack cannot be blocked", "They move the farthest", "They can move backwards", "They are worth the most"], ok: 0, why: "A knight's check or attack cannot be blocked, so the only answer is to move away." },
  ],
  "Pins": [
    { q: "A knight stands between a rook and its own king on the same file. What is this?", a: ["A pin", "A fork", "A skewer", "A discovered attack"], ok: 0, why: "The knight cannot move without exposing the king behind it: it is pinned." },
    { q: "What is a strong way to use a pin?", a: ["Attack the pinned piece again, ideally with a pawn", "Trade the pinning piece at once", "Move your king closer", "Ignore it and develop"], ok: 0, why: "A pinned piece cannot run away, so adding attackers often wins it." },
  ],
  "Skewers": [
    { q: "How is a skewer different from a pin?", a: ["The more valuable piece is in front and must move, exposing the one behind", "A skewer only uses knights", "A skewer attacks three pieces", "There is no difference"], ok: 0, why: "In a pin the valuable piece is behind; in a skewer it is in front and has to step aside." },
    { q: "Which pieces can make skewers?", a: ["Bishops, rooks and queens", "Only knights", "Only pawns", "Only the king"], ok: 0, why: "Skewers need a long-range piece that attacks along a line." },
  ],
  "Discovered attacks": [
    { q: "What is a discovered attack?", a: ["Moving one piece out of the way so another piece behind it attacks", "Finding a hidden piece", "Attacking with two pawns", "A check from the king"], ok: 0, why: "The piece that moves can make its own threat while the piece behind it attacks too." },
    { q: "Why is a discovered check so strong?", a: ["The moving piece can go anywhere, because the opponent must answer the check first", "It always wins the queen", "It cannot be blocked", "It is always checkmate"], ok: 0, why: "While the king deals with the check, the piece that moved can grab something." },
  ],
  "Smothered mate": [
    { q: "In a smothered mate, what traps the king?", a: ["Its own pieces", "Two rooks", "The enemy king", "Pawns on the 4th rank"], ok: 0, why: "The king is surrounded by its own pieces, and a knight gives the mate." },
    { q: "Which piece gives a smothered mate?", a: ["A knight", "A bishop", "A rook", "A queen"], ok: 0, why: "Only a knight can check a king that is boxed in by its own pieces." },
  ],
  "The queen sacrifice": [
    { q: "When is it right to give up your queen?", a: ["When you have calculated that it leads to mate or wins more back", "Whenever the opponent's king is castled", "When you are losing", "Never"], ok: 0, why: "A sacrifice is only good when you have seen what you get for it." },
    { q: "Before a sacrifice, what should you look at first?", a: ["Every check, capture and threat that follows", "Only your opponent's best piece", "How many pawns you have", "The clock"], ok: 0, why: "Checks, captures and threats are the forcing moves, so calculate them first." },
  ],
  "Crisscross bishops": [
    { q: "What makes two bishops side by side so dangerous to a king?", a: ["They cover neighbouring diagonals, so together they control many squares around the king", "They can jump over pieces", "They move like rooks", "They protect each other"], ok: 0, why: "Two bishops on next-door diagonals leave the king very few safe squares." },
    { q: "Which squares can a single bishop never reach?", a: ["The squares of the other color", "The corners", "The center", "The back rank"], ok: 0, why: "A bishop stays on one color, so two bishops work best as a pair." },
  ],
  "Rook lift attack": [
    { q: "What is a rook lift?", a: ["Moving a rook up the board, for example to the 3rd rank, so it can swing across to attack", "Castling on the other side", "Promoting a pawn to a rook", "Trading rooks"], ok: 0, why: "From the 3rd rank a rook can reach the g- or h-file in one move." },
    { q: "In the lesson's attack, what is true about every White move?", a: ["Every move is a check", "Every move is a capture", "Every move is a pawn move", "Every move is a quiet move"], ok: 0, why: "Forcing checks leave the defender no time to bring help." },
  ],
  "Final test: mixed tactics": [
    { q: "In a real game, what routine helps you find tactics?", a: ["Look at every check, capture and threat, for both sides", "Always move the queen first", "Only look at your own moves", "Play the first move you see"], ok: 0, why: "Checks, captures and threats for both sides catch most tactics." },
  ],

  // ----- Openings Made Simple -----
  "Opening principles": [
    { q: "Which three rules win most openings?", a: ["Control the center, develop knights and bishops, castle early", "Move the queen out, push side pawns, attack fast", "Move each piece many times, keep the king in the center, trade queens", "Push every pawn two squares"], ok: 0, why: "Center, development and king safety come first in every opening." },
    { q: "Why do players often bring a bishop to c4 early?", a: ["It aims at f7, Black's weakest square", "It protects the king", "It blocks the d-pawn", "It controls a8"], ok: 0, why: "The bishop on c4 points straight at f7." },
  ],
  "The Italian Game": [
    { q: "In the Italian Game, what is White's c3 for?", a: ["It prepares d4 to build a big center", "It protects the king", "It attacks the black queen", "It makes room for the queen on c2 only"], ok: 0, why: "c3 supports a later d4 push." },
    { q: "What kind of opening is the Italian with c3 and d3?", a: ["A calm, slow-building opening", "A wild gambit", "A defense for Black", "An endgame"], ok: 0, why: "White builds slowly and keeps d4 for later." },
  ],
  "The Ruy Lopez": [
    { q: "What does White's bishop on b5 attack in the Ruy Lopez?", a: ["The knight that defends e5", "The black king directly", "The a8 rook", "The d7 pawn"], ok: 0, why: "Pressure on the c6 knight means pressure on e5." },
    { q: "Why does White play c3 later in the main line?", a: ["To prepare d4 and give the bishop a retreat to c2", "To attack the knight on b5", "To castle queenside", "To trap the queen"], ok: 0, why: "c3 supports d4 and makes a home for the bishop." },
  ],
  "The Queen's Gambit": [
    { q: "What does White offer with 2.c4 in the Queen's Gambit?", a: ["A pawn, to pull Black's d-pawn away from the center", "A knight", "The queen", "Nothing, c4 is safe"], ok: 0, why: "If Black takes on c4, White gets a strong center." },
    { q: "In the Declined line, how does Black keep the d5 pawn?", a: ["With ...e6", "With ...b5", "With ...Qa5", "With ...h6 at once"], ok: 0, why: "...e6 supports d5 and keeps a solid center." },
  ],
  "The London System": [
    { q: "What is the key early move order in the London System?", a: ["The bishop goes to f4 before e3", "e3 first, then the bishop", "Queen to b3 on move one", "Castle on move two"], ok: 0, why: "Bf4 before e3 keeps the bishop from being locked in." },
    { q: "Which pawns make the London's solid pyramid?", a: ["c3, d4 and e3", "a4, b4 and c4", "f4, g4 and h4", "e4, f4 and g4"], ok: 0, why: "c3-d4-e3 is the London's solid structure." },
  ],
  "The Sicilian Defense": [
    { q: "What does Black get after trading the c-pawn for White's d-pawn in the Sicilian?", a: ["An extra central pawn and an open c-file", "An extra piece", "A free castle", "A trapped white queen"], ok: 0, why: "Black trades a wing pawn for a center pawn." },
    { q: "Which famous Sicilian line starts with ...a6 on move five?", a: ["The Najdorf", "The Dragon", "The London", "The Fried Liver"], ok: 0, why: "5...a6 is the Najdorf." },
  ],
  "The French Defense": [
    { q: "What does 1...e6 prepare in the French Defense?", a: ["...d5 with a pawn ready to recapture", "...Qh4 checkmate", "...g5", "Queenside castling at once"], ok: 0, why: "e6 supports the ...d5 challenge to e4." },
    { q: "After the pawn chain forms, where does Black usually attack?", a: ["On the queenside, with moves like ...c5", "On the kingside with the king", "Nowhere, Black only defends", "On the h-file"], ok: 0, why: "Black hits the base of White's chain with ...c5 (and ...f6)." },
  ],
  "The Caro-Kann Defense": [
    { q: "How is the Caro-Kann different from the French?", a: ["The light-squared bishop gets out before ...e6", "Black plays ...e5 at once", "The queen comes out first", "Black never plays ...d5"], ok: 0, why: "...c6 prepares ...d5 without blocking the c8 bishop." },
    { q: "Where does Black's bishop go in the lesson line?", a: ["f5, then g6", "b7", "e7", "a6"], ok: 0, why: "The bishop develops to f5 and retreats to the safe g6 square." },
  ],
  "The Scotch Game": [
    { q: "How does White play in the Scotch Game?", a: ["Opens the center at once with 3.d4", "Plays slowly with c3 and d3", "Fianchettoes both bishops", "Pushes the h-pawn"], ok: 0, why: "3.d4 strikes the center straight away." },
    { q: "Why does White play c3 in the lesson line?", a: ["So the pawn backs up the d4 knight", "To trap the black queen", "To castle queenside", "To open the a-file"], ok: 0, why: "With c3 the knight on d4 is safe." },
  ],
  "The Scandinavian Defense": [
    { q: "Why is the queen safe on a5 in the Scandinavian?", a: ["It pins the c3 knight and is hard to attack", "It cannot be attacked by anything", "It protects the king", "It is defended by a rook"], ok: 0, why: "On a5 the queen is out of the way and active." },
    { q: "Which piece does Black try to develop before ...e6?", a: ["The light-squared bishop", "The king's rook", "The h-pawn", "The b8 knight"], ok: 0, why: "Bishop to f5 first, then ...e6." },
  ],
  "The King's Indian Defense": [
    { q: "What is the idea of the King's Indian Defense?", a: ["Let White build a big center, then attack it", "Copy every White move", "Trade queens early", "Keep the king in the center"], ok: 0, why: "Black allows the center, then fights it with ...e5 and ...f5." },
    { q: "After White plays d5 and closes the center, where does Black attack?", a: ["On the kingside, with ...f5", "On the queenside with ...b5 only", "In the center", "Black stops attacking"], ok: 0, why: "Each side attacks on its own wing: Black storms the kingside." },
  ],
  "The Slav Defense": [
    { q: "How does Black defend d5 in the Slav?", a: ["With ...c6", "With ...e6", "With ...Qd6", "With ...Nf6 only"], ok: 0, why: "...c6 defends d5 and keeps the c8 bishop free." },
    { q: "Why does White play a4 in the lesson line?", a: ["To stop ...b5, so the c4 pawn can be won back", "To attack the king", "To make room for the rook", "To trap the bishop"], ok: 0, why: "Without ...b5, Black cannot hold the extra pawn." },
  ],
  "The English Opening": [
    { q: "Which square does 1.c4 control from the side?", a: ["d5", "e4", "f5", "b6"], ok: 0, why: "1.c4 controls d5 and keeps the center flexible." },
    { q: "What does the bishop on g2 do in the English?", a: ["Presses the long diagonal and the queenside", "Protects h1 only", "Attacks f7", "Nothing, it is blocked"], ok: 0, why: "The fianchettoed bishop aims down the long diagonal." },
  ],
  "Trap to know: Legal's mate": [
    { q: "In Legal's mate, why is Black's pin on the f3 knight 'not really a pin'?", a: ["White can give up the queen and still mate", "The knight is defended twice", "The king is behind the knight", "The bishop is pinned instead"], ok: 0, why: "Nxe5 ignores the pin: if Black takes the queen, it is mate." },
    { q: "What should Black play instead of taking the queen?", a: ["5...dxe5, losing only a pawn", "5...Qe7", "5...Kd7", "5...f6"], ok: 0, why: "Taking the knight costs a pawn but avoids mate." },
  ],
  "Trap to know: stopping Scholar's mate": [
    { q: "White's queen and bishop aim at f7. What is a calm defense?", a: ["Block with a developing move, then chase the queen with your pieces", "Move the king", "Push the h-pawn", "Trade your queen at once"], ok: 0, why: "Moves like ...g6, ...Nf6 and ...Qe7 stop the threat and gain time." },
    { q: "What is the main risk of bringing the queen out early?", a: ["The opponent develops with tempo by attacking it", "It cannot go back", "It loses the right to castle", "Nothing, it is always good"], ok: 0, why: "Each attack on the queen gives the defender a free developing move." },
  ],
  "Trap to know: the Fried Liver": [
    { q: "In the Fried Liver, which Black move is the mistake?", a: ["5...Nxd5", "2...Nc6", "3...Nf6", "4...d5"], ok: 0, why: "After ...Nxd5, the sacrifice Nxf7 drags the king into the center." },
    { q: "What should Black play on move five instead?", a: ["5...Na5", "5...Ke7", "5...Qe7", "5...h6"], ok: 0, why: "5...Na5 hits the c4 bishop and avoids the attack." },
  ],

  // ----- Endgame Essentials -----
  "Queen mate in one": [
    { q: "Can a queen checkmate a lone king without her own king's help?", a: ["No, she needs her king's help", "Yes, always", "Only in the corner", "Only with a pawn"], ok: 0, why: "The queen pushes the king to the edge, then her king helps finish." },
    { q: "Before every queen move in these endings, what must you check?", a: ["That the enemy king still has a legal move (no stalemate)", "That your king is in the center", "That the queen is on a light square", "That you have castled"], ok: 0, why: "If the king has no move and is not in check, it is stalemate, a draw." },
  ],
  "Queen mate in two": [
    { q: "If there is no mate in one, what should you look for?", a: ["A quiet move that boxes the king in, then mate", "A random check", "Trading the queen", "Moving the king away"], ok: 0, why: "A quiet move first, then mate on the next move." },
    { q: "What is the most common way to throw away these wins?", a: ["Stalemate", "Losing on time", "Running out of moves", "Promoting a pawn"], ok: 0, why: "Most lost wins in these endings are stalemates." },
  ],
  "Rook mate in one": [
    { q: "Where does the rook give mate against a lone king?", a: ["On the edge of the board", "In the center", "On a diagonal", "Next to its own king only"], ok: 0, why: "The king must be on the edge for a rook mate." },
    { q: "Where should your king usually stand for a rook mate?", a: ["Straight across from the enemy king, one square between", "Far away in a corner", "Diagonally next to the rook", "Behind the rook"], ok: 0, why: "Your king takes away the squares in front of the enemy king." },
  ],
  "Rook mate in two": [
    { q: "What does a rook check that takes no squares away usually do?", a: ["It just chases the king around", "It is always mate", "It wins a piece", "It stalemates"], ok: 0, why: "Look for a quiet move instead that leaves the king no good choice." },
    { q: "Why give rook checks from far away?", a: ["So the enemy king cannot attack the rook", "Because the rook moves faster", "To avoid stalemate", "Because it looks better"], ok: 0, why: "A rook next to the enemy king can be captured." },
  ],
  "Two rooks: the ladder": [
    { q: "Do two rooks need their king's help to mate?", a: ["No, they work like a ladder", "Yes, always", "Only in the corner", "Only with a pawn"], ok: 0, why: "One rook guards a line, the other checks on the next line." },
    { q: "Where should the rooks stay during the ladder?", a: ["Far away from the enemy king", "Right next to the enemy king", "On the same square color", "Next to each other on the back rank"], ok: 0, why: "Far away, so the king can never attack one of them." },
  ],
  "Queen and rook together": [
    { q: "How do a queen and rook mate together?", a: ["One cuts the king off, the other checks on the edge", "Both check at the same time", "They need the king's help", "They push a pawn"], ok: 0, why: "It is the ladder idea again, with a stronger piece." },
  ],
  "Final test: mate the lone king": [
    { q: "What order of ideas did the endgame lessons teach?", a: ["Take squares away, watch for stalemate, then mate", "Check every move until mate", "Trade pieces, then promote", "Bring the king to the center first"], ok: 0, why: "Boxing the king in carefully is how you finish these endings." },
  ],
};
