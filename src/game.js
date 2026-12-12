import { Chess } from 'chess.js';

const COLOR_NAME = { w: 'White', b: 'Black' };

export function gameOverText(chess) {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'b' : 'w';
    return `Checkmate. ${COLOR_NAME[winner]} wins.`;
  }
  if (chess.isStalemate()) return 'Draw by stalemate.';
  if (chess.isInsufficientMaterial()) return 'Draw by insufficient material.';
  if (chess.isThreefoldRepetition()) return 'Draw by threefold repetition.';
  if (chess.isDrawByFiftyMoves()) return 'Draw by the 50-move rule.';
  return null;
}

export function toUci(move) {
  return move.from + move.to + (move.promotion ?? '');
}

export function legalUciMoves(chess) {
  return chess.moves({ verbose: true }).map(toUci);
}

export function fromUci(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

// Undoes moves until the player's own last move is taken back, so it is their turn again.
export function takeBack(chess, playerColor) {
  const history = chess.history({ verbose: true });
  const lastOwn = history.findLastIndex((m) => m.color === playerColor);
  if (lastOwn === -1) return 0;
  const count = history.length - lastOwn;
  for (let i = 0; i < count; i++) chess.undo();
  return count;
}

export function movePairs(chess) {
  const pairs = [];
  for (const move of chess.history({ verbose: true })) {
    const number = Number(move.before.split(' ')[5]);
    let row = pairs.at(-1);
    if (!row || row.number !== number) {
      row = { number, white: null, black: null };
      pairs.push(row);
    }
    row[move.color === 'w' ? 'white' : 'black'] = move.san;
  }
  return pairs;
}

// A ply counts moves from the start; null means the live position at the end of the game.
export function reviewPly(ply, total) {
  const clamped = Math.max(0, Math.min(total, ply));
  return clamped === total ? null : clamped;
}

export function navigatePly(action, current, total) {
  const at = current ?? total;
  const target = { first: 0, back: at - 1, forward: at + 1, last: total }[action];
  return reviewPly(target, total);
}

export function positionAt(chess, ply) {
  const history = chess.history({ verbose: true });
  if (ply >= history.length) return chess;
  return new Chess(ply === 0 ? history[0].before : history[ply - 1].after);
}

// A new game with the first ply moves of chess as its history, from the same starting position.
export function gameUntil(chess, ply) {
  const history = chess.history({ verbose: true });
  const next = history.length ? new Chess(history[0].before) : new Chess(chess.fen());
  for (const move of history.slice(0, ply)) next.move(move.san);
  return next;
}

export const LINE_PLIES = 6;

// The moves of an engine line from fen, stopping at the first one that is not legal.
export function lineMoves(fen, pv = [], plies = LINE_PLIES) {
  const chess = new Chess(fen);
  const moves = [];
  for (const uci of pv.slice(0, plies)) {
    try {
      moves.push(chess.move(fromUci(uci)));
    } catch {
      break;
    }
  }
  return moves;
}

export function lineText(moves) {
  return moves
    .map((m, i) => {
      const number = m.before.split(' ')[5];
      if (m.color === 'w') return `${number}. ${m.san}`;
      return i === 0 ? `${number}... ${m.san}` : m.san;
    })
    .join(' ');
}
