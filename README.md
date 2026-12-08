# Chess Coach

A small local chess trainer. Play against a bot whose strength goes from about 400 up to full engine strength. Everything runs in your browser; nothing is sent anywhere.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

`npm install` also copies the Stockfish engine files into `public/stockfish/`. If that folder is ever missing, run `npm run copy-engine`.

## Reviewing moves

Use the four buttons at the bottom of the side panel, the arrow keys (Left and Right step one move, Up or Home jumps to the start, Down or End returns to the game), or click any move in the list. While you look at an earlier position you cannot move pieces, and the bot keeps playing in the background. After one of the bot's moves the coach shows its notes for that move. What if is turned off while reviewing.

## The coach

After each of the bot's moves the coach describes what it did and asks you a question to think about first. Press Show answer to see why it matters (with the exchange counted in points: pawn 1, knight 3, bishop 3, rook 5, queen 9), up to three good moves (green arrows), up to two tempting mistakes (orange arrows) and a short lesson. Your own moves are graded Best, Good, Inaccuracy, Mistake or Blunder against the engine; the grade shows at the top of the coach and as a small mark in the move list. The rules behind the explanations live in `src/reasoning.js`.

Click an option to open its details: how far it is from the best move in pawns, what it does, and the engine's expected line (for a tempting mistake, how they punish it). Show on board plays that line on the board as a preview; step through it with the review buttons or arrow keys, and Back to game (or Escape) returns to your game exactly as it was. The coach, the review and My games also name the opening, with a short explanation for the common ones.

The evaluation bar beside the board shows the engine's score of the position on the board, taken from the searches the coach and the verdicts already ran (a full bar with a label such as M3 means a forced mate). While the coach's question is unanswered it stays neutral, so it does not give the answer away; it shows after Show answer, while reviewing moves and in game review. It is hidden while the coach is off, and Show evaluation bar in the More menu turns it off.

## Blunder warning

With Blunder warning on (a switch in the More menu, on by default), every move you make is first checked by the engine. If it would be graded Blunder (it loses 3 points or more, or lets them force checkmate when the best move did not), the move is held back and the board says what goes wrong, without naming the better move. Choose another move or play it anyway. While the engine is busy the board shows Checking...; after about 3 seconds the move is played without a check.

## Draws and resigning

Offer draw asks the bot for a draw on your move. It accepts only after 30 full moves and when the engine scores the position within half a pawn either way; otherwise the coach says why it declined. The bot itself offers a draw (Accept or Decline) in a level endgame: after 40 moves, no queens, equal material of at most 8 points per side and an engine score within 0.3 for the last 6 plies, at most once every 15 moves. It never resigns. Resign asks Yes or No first. A resigned or agreed game is saved and reviewed like any finished game.

When fewer than 20 moves are left before the 50-move rule, the status line counts them down. After the bot's move the coach says when the position is a draw with correct play. When you are losing it names a perpetual check, stalemate or repetition among the good moves; when you are winning the blunder warning and the verdict call out a move that stalemates them, lets them check forever or repeats the position a third time. The rules live in `src/draws.js`.

## Game review, imports and saved games

When a game ends, or whenever you press Review game in the More menu, the Review tab opens. It counts your moves per grade, shows an accuracy and lists the key moments: every Mistake and Blunder, and every missed win (their move let you win 2 points or more, or force mate, and your reply did not). Click a moment to jump to it; the coach shows the full explanation. Moves that were not graded during the game are analysed in the background, yours first; once the game is over the opponent's moves are analysed too.

The review opens with a summary: your accuracy, the opening and the move where the game left known opening moves (and who left them first), how you did in the opening, middlegame and endgame (each move counts in the phase of the position it was played from, by the same rule as the coach's This game card), and up to three lessons from this game's mistakes, most frequent first, with the moves where they happened. Below it a graph shows the evaluation after every move from your side (above the line you are better), clamped at 10 pawns so one big number does not flatten the rest; dots mark your mistakes and blunders, and clicking the graph or using the arrow keys on it jumps to that move.

Start guided review steps through every move of both sides with Back and Next (or the usual review buttons and arrow keys). Each step names the move and grades it: Book while the position is still in the openings table, otherwise Best, Good, Inaccuracy, Mistake or Blunder, or Missed win. It says what the move did and, when it was not the best, what was better and why, with an arrow on the board and Show on board to play the better line. For the opponent's mistakes it names the answer you had. Practise your mistakes steps only through your Mistakes, Blunders and missed wins. Find a better move sets up the position before your mistake: make a move on the board and the engine judges it (anything within the coach's good margin of the best move counts). After a miss it explains why the try does not work and gives a hint: first a question about the position, then a mark on the piece to move; the third miss shows the answer. The real game, its move list and its saved record are never changed. The rules live in `src/review.js` and `src/evalgraph.js`.

Accuracy is the average of a score per move: `100 * max(0, 1 - loss / 300)`, where loss is how many centipawns (hundredths of a pawn) your move is worse than the engine's best. The best move scores 100, a 150 cp loss scores 50 and a blunder (300 cp or more) scores 0.

Import PGN (on the start screen or in the More menu) loads a game from PGN text for review only (it is not playable; New game returns to the start screen). Pick which side you played; the player names come from the White and Black tags.

Finished, left (unfinished) and imported games are saved in your browser's local storage (the newest 200). A game you leave is saved once you have made a move. My games lists them; click one to review it again or delete it. A game whose review did not finish shows Not analysed; opening it runs the review and saves its accuracy. Each Mistake and Blunder is given one category (Allowed checkmate, Walked into a fork, Ignored their threat, Left a piece hanging, Bad trade, Missed a win, Missed a draw, Let them escape or Other), and My games shows your three most common ones with a lesson for each. The rules live in `src/review.js`.

Other commands:

- `npm run build` builds a static site into `dist/`.
- `npm test` runs the unit tests.
- `npm run copy-pieces` extracts the piece images into `src/pieces/` again (they are already included).
- `npm run build-openings -- <folder>` rebuilds `public/openings.json` from the `a.tsv` to `e.tsv` files of lichess-org/chess-openings downloaded into that folder.

## How the bot is weakened

Stockfish on its own is far too strong for a beginner. For every bot move the app asks Stockfish for several candidate lines (MultiPV) at a low depth, then picks one depending on the chosen level. Lower levels often choose a weaker line and sometimes play a random legal move, so they make real mistakes. At full strength it plays the best move, except in the first 10 moves, where it picks at random among moves within 0.2 pawns of the best, so its openings vary. The level settings live in `src/bot.js`.

## Licence note

Stockfish is free software under the GNU General Public License v3. This project uses the WebAssembly build from the `stockfish` npm package (Stockfish.js by Nathan Rugg) and bundles it for personal, local use. The licence text ships with the package in `node_modules/stockfish/Copying.txt`.

Opening names come from lichess-org/chess-openings (https://github.com/lichess-org/chess-openings), released under CC0. `public/openings.json` is built from it; the short opening explanations are our own.

The chess pieces are the "cburnett" set by Colin M. L. Burnett, licensed under the Creative Commons Attribution-ShareAlike 3.0 licence (https://creativecommons.org/licenses/by-sa/3.0/). The SVG files in `src/pieces/` were extracted unchanged, apart from adding a `viewBox` so they scale, from `assets/chessground.cburnett.css` in the `chessground` npm package (version 9.2.1, a development dependency only). They are shared under the same licence.
