import { Chess } from 'chess.js';
import { toUci } from './game.js';

export const LEVELS = [
  { id: '400', label: '~400', depth: 6, multipv: 10, randomChance: 0.15, temperature: 220 },
  { id: '600', label: '~600', depth: 7, multipv: 10, randomChance: 0.1, temperature: 150 },
  { id: '800', label: '~800', depth: 8, multipv: 8, randomChance: 0.05, temperature: 100 },
  { id: '1000', label: '~1000', depth: 9, multipv: 8, randomChance: 0.025, temperature: 60 },
  { id: '1200', label: '~1200', depth: 10, multipv: 6, randomChance: 0.01, temperature: 30 },
  { id: 'full', label: 'Full strength', depth: 14, multipv: 1, randomChance: 0, temperature: 0, openingLines: 3 },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export const MATE_VALUE = 100000;
// Caps how much a single line can be penalised, so even a missed mate keeps a tiny chance at weak levels.
const MAX_LOSS = 1000;
const OPENING_MOVES = 10;
// In the opening, full strength picks at random among lines this close to the best, so its games differ.
export const OPENING_MARGIN = 20;

export function inOpening(fen) {
  return Number(fen.split(' ')[5]) <= OPENING_MOVES;
}

export function searchLines(level, fen) {
  return level.openingLines && inOpening(fen) ? level.openingLines : level.multipv;
}

export function lineValue(line) {
  if (line.mate != null) {
    return line.mate > 0 ? MATE_VALUE - line.mate : -MATE_VALUE - line.mate;
  }
  return line.scoreCp ?? 0;
}

export function pickMove(lines, legalMoves, level, rng = Math.random, opening = false) {
  if (legalMoves.length === 0) return null;
  const randomMove = () => legalMoves[Math.floor(rng() * legalMoves.length)];

  const candidates = lines.filter((l) => legalMoves.includes(l.move));
  if (candidates.length === 0) return randomMove();
  if (rng() < level.randomChance) return randomMove();

  const values = candidates.map(lineValue);
  const best = Math.max(...values);
  if (level.temperature <= 0) {
    const top = candidates[values.indexOf(best)];
    if (!opening || !level.openingLines || top.mate != null) return top.move;
    const close = candidates.filter((l, i) => l.mate == null && values[i] >= best - OPENING_MARGIN);
    return close[Math.floor(rng() * close.length)].move;
  }

  const weights = values.map((v) => Math.exp(-Math.min(best - v, MAX_LOSS) / level.temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i].move;
  }
  return candidates[candidates.length - 1].move;
}

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

// Used when the engine fails on a position: mate in one, else the biggest capture, else any legal move.
export function fallbackMove(fen, rng = Math.random) {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  const mate = moves.find((m) => {
    chess.move(m);
    const found = chess.isCheckmate();
    chess.undo();
    return found;
  });
  if (mate) return toUci(mate);
  const captures = moves.filter((m) => m.captured).sort((a, b) => PIECE_VALUE[b.captured] - PIECE_VALUE[a.captured]);
  if (captures.length) return toUci(captures[0]);
  return toUci(moves[Math.floor(rng() * moves.length)]);
}
