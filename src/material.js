import { PIECE_VALUES } from './coach.js';

const ORDER = ['p', 'n', 'b', 'r', 'q'];

// Keyed by the capturing colour, so w lists the black pieces White has taken.
export function capturedPieces(moves) {
  const counts = { w: {}, b: {} };
  for (const move of moves) {
    if (move.captured) counts[move.color][move.captured] = (counts[move.color][move.captured] ?? 0) + 1;
  }
  const grouped = (taken) => ORDER.filter((type) => taken[type]).map((type) => ({ type, count: taken[type] }));
  return { w: grouped(counts.w), b: grouped(counts.b) };
}

// Counted from the board rather than the captures, so a promoted pawn adds its new value.
export function materialBalance(board) {
  let balance = 0;
  for (const piece of board.flat()) {
    if (piece) balance += (piece.color === 'w' ? 1 : -1) * PIECE_VALUES[piece.type];
  }
  return balance;
}
