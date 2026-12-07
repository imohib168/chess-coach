import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { capturedPieces, materialBalance } from '../src/material.js';

function play(fen, moves) {
  const chess = new Chess(fen);
  for (const san of moves) chess.move(san);
  return chess;
}

describe('capturedPieces', () => {
  it('is empty at the start', () => {
    expect(capturedPieces([])).toEqual({ w: [], b: [] });
  });

  it('groups captures by the capturing side and orders them by type', () => {
    const chess = play(undefined, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2', 'Bg4', 'Nb5', 'Bxd1', 'Kxd1']);
    expect(capturedPieces(chess.history({ verbose: true }))).toEqual({
      w: [
        { type: 'p', count: 1 },
        { type: 'b', count: 1 },
        { type: 'q', count: 1 },
      ],
      b: [
        { type: 'p', count: 2 },
        { type: 'q', count: 1 },
      ],
    });
  });

  it('counts an en passant capture as a pawn', () => {
    const chess = play('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', ['exd6']);
    expect(capturedPieces(chess.history({ verbose: true }))).toEqual({ w: [{ type: 'p', count: 1 }], b: [] });
  });
});

describe('materialBalance', () => {
  it('is level at the start', () => {
    expect(materialBalance(new Chess().board())).toBe(0);
  });

  it('is positive when White is ahead and negative when Black is', () => {
    expect(materialBalance(play(undefined, ['e4', 'd5', 'exd5']).board())).toBe(1);
    expect(materialBalance(play(undefined, ['e4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Qxd2+']).board())).toBe(-1);
  });

  it('counts a promoted piece at its new value', () => {
    expect(materialBalance(play('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a8=Q+']).board())).toBe(9);
  });
});
