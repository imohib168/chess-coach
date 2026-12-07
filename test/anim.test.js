import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { boardDiff } from '../src/anim.js';

function diff(fen, moves) {
  const chess = new Chess(fen);
  const before = chess.board();
  for (const san of moves) chess.move(san);
  return boardDiff(before, chess.board());
}

describe('boardDiff', () => {
  it('slides a quiet move', () => {
    expect(diff(undefined, ['e4'])).toEqual({ moves: [{ from: 'e2', to: 'e4', piece: { type: 'p', color: 'w', square: 'e4' } }], captured: [], appeared: [] });
  });

  it('fades the captured piece', () => {
    const result = diff('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', ['exd5']);
    expect(result.moves.map(({ from, to }) => [from, to])).toEqual([['e4', 'd5']]);
    expect(result.captured).toEqual([{ square: 'd5', piece: { type: 'p', color: 'b', square: 'd5' } }]);
  });

  it('fades an en passant pawn from its own square', () => {
    const result = diff('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', ['exd6']);
    expect(result.moves.map(({ from, to }) => [from, to])).toEqual([['e5', 'd6']]);
    expect(result.captured.map((c) => c.square)).toEqual(['d5']);
  });

  it('moves both king and rook when castling', () => {
    const result = diff('4k3/8/8/8/8/8/8/4K2R w K - 0 1', ['O-O']);
    expect(result.moves.map(({ from, to }) => `${from}${to}`).sort()).toEqual(['e1g1', 'h1f1']);
    expect(result.captured).toEqual([]);
  });

  it('slides a promoted pawn to its new piece', () => {
    const result = diff('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a8=Q+']);
    expect(result.moves.map(({ from, to, piece }) => [from, to, piece.type])).toEqual([['a7', 'a8', 'q']]);
  });

  it('brings a captured piece back when a capture is taken back', () => {
    const chess = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
    chess.move('exd5');
    const before = chess.board();
    chess.undo();
    const result = boardDiff(before, chess.board());
    expect(result.moves.map(({ from, to }) => [from, to])).toEqual([['d5', 'e4']]);
    expect(result.appeared.map((a) => a.square)).toEqual(['d5']);
  });

  it('is empty for the same position and null for a big jump', () => {
    expect(diff(undefined, [])).toEqual({ moves: [], captured: [], appeared: [] });
    expect(diff(undefined, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])).toBeNull();
  });
});
