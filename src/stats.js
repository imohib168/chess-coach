import { Chess } from 'chess.js';
import { PIECE_VALUES } from './coach.js';
import { resultFor } from './pgn.js';
import { LABELS, moveScore, topMistakes } from './review.js';

const OPENING_MOVES = 10;
// Knights, bishops, rooks and queens: 14 at the start, so 12 means at most one trade.
const OPENING_PIECES = 12;
// Both sides' pieces other than pawns and kings, out of 62 at the start (for example two rooks and a bishop each).
const ENDGAME_MATERIAL = 26;
const RECENT_GAMES = 5;
const PHASES = ['Opening', 'Middlegame', 'Endgame'];

export function gamePhase(board, moveNumber) {
  const pieces = board.flat().filter((p) => p && p.type !== 'p' && p.type !== 'k');
  if (moveNumber <= OPENING_MOVES && pieces.length >= OPENING_PIECES) return 'Opening';
  const material = pieces.reduce((sum, p) => sum + PIECE_VALUES[p.type], 0);
  return material <= ENDGAME_MATERIAL ? 'Endgame' : 'Middlegame';
}

// A move belongs to the phase of the position it was played from.
export function phaseOf(fen) {
  const chess = new Chess(fen);
  return gamePhase(chess.board(), chess.moveNumber());
}

// entries are the player's moves, each with its phase and its verdict (null until analysed).
// A phase without a move of the player's is left out.
export function phaseStats(entries) {
  return PHASES.map((phase) => {
    const moves = entries.filter((e) => e.phase === phase);
    const scored = moves.filter((e) => e.verdict);
    const accuracy = scored.length ? Math.round(scored.reduce((sum, e) => sum + moveScore(e.verdict.loss), 0) / scored.length) : null;
    const count = (label) => scored.filter((e) => e.verdict.label === label).length;
    return { phase, moves: moves.length, analysed: scored.length, accuracy, mistakes: count('Mistake'), blunders: count('Blunder') };
  }).filter((p) => p.moves > 0);
}

export function phaseText({ phase, accuracy, mistakes, blunders }) {
  if (accuracy === null) return `${phase}: not analysed yet.`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const errors = [mistakes && plural(mistakes, 'mistake'), blunders && plural(blunders, 'blunder')].filter(Boolean);
  return `${phase}: ${accuracy}% accuracy, ${errors.length ? errors.join(' and ') : 'no mistakes'}.`;
}

export function verdictTally(labels) {
  return LABELS.map((label) => ({ label, count: labels.filter((l) => l === label).length })).filter((t) => t.count > 0);
}

export function tallyText(tally) {
  return tally.map(({ label, count }) => `${count} ${label}`).join(', ');
}

// games are newest first, as loadGames returns them.
export function progressStats(games) {
  const scored = games.filter((g) => typeof g?.accuracy === 'number');
  const accuracy = scored.length ? Math.round(scored.reduce((sum, g) => sum + g.accuracy, 0) / scored.length) : null;
  return {
    played: games.length,
    recent: games.map((g) => resultFor(g?.result, g?.color)).filter((r) => r !== 'Unfinished').slice(0, RECENT_GAMES),
    accuracy,
    analysed: scored.length,
    common: topMistakes(games, 1)[0] ?? null,
  };
}
