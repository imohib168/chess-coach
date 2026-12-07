import { PIECE_VALUES } from './coach.js';
import { resultFor } from './pgn.js';
import { LABELS, topMistakes } from './review.js';

const OPENING_MOVES = 10;
// Knights, bishops, rooks and queens: 14 at the start, so 12 means at most one trade.
const OPENING_PIECES = 12;
// Both sides' pieces other than pawns and kings, out of 62 at the start (for example two rooks and a bishop each).
const ENDGAME_MATERIAL = 26;
const RECENT_GAMES = 5;

export function gamePhase(board, moveNumber) {
  const pieces = board.flat().filter((p) => p && p.type !== 'p' && p.type !== 'k');
  if (moveNumber <= OPENING_MOVES && pieces.length >= OPENING_PIECES) return 'Opening';
  const material = pieces.reduce((sum, p) => sum + PIECE_VALUES[p.type], 0);
  return material <= ENDGAME_MATERIAL ? 'Endgame' : 'Middlegame';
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
    recent: games.slice(0, RECENT_GAMES).map((g) => resultFor(g?.result, g?.color)),
    accuracy,
    analysed: scored.length,
    common: topMistakes(games, 1)[0] ?? null,
  };
}
