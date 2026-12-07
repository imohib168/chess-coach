import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { navigatePly, positionAt, reviewPly } from '../src/game.js';

describe('reviewPly', () => {
  it('clamps into the game and treats the last ply as live', () => {
    expect(reviewPly(-3, 6)).toBe(0);
    expect(reviewPly(2, 6)).toBe(2);
    expect(reviewPly(6, 6)).toBeNull();
    expect(reviewPly(9, 6)).toBeNull();
  });

  it('stays live when there are no moves', () => {
    expect(reviewPly(0, 0)).toBeNull();
  });
});

describe('navigatePly', () => {
  it('steps back from the live position', () => {
    expect(navigatePly('back', null, 6)).toBe(5);
    expect(navigatePly('first', null, 6)).toBe(0);
  });

  it('does not step past the start', () => {
    expect(navigatePly('back', 0, 6)).toBe(0);
    expect(navigatePly('first', 0, 6)).toBe(0);
  });

  it('returns to live when stepping onto or past the last move', () => {
    expect(navigatePly('forward', 5, 6)).toBeNull();
    expect(navigatePly('forward', null, 6)).toBeNull();
    expect(navigatePly('last', 2, 6)).toBeNull();
  });

  it('steps forward inside the game', () => {
    expect(navigatePly('forward', 2, 6)).toBe(3);
  });

  it('keeps a reviewed ply when the game grows', () => {
    expect(navigatePly('forward', 2, 7)).toBe(3);
    expect(navigatePly('back', 2, 7)).toBe(1);
  });
});

describe('positionAt', () => {
  const chess = new Chess();
  for (const san of ['e4', 'e5', 'Nf3']) chess.move(san);

  it('returns the start, a middle position and the live game', () => {
    expect(positionAt(chess, 0).fen()).toBe(new Chess().fen());
    expect(positionAt(chess, 2).fen()).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(positionAt(chess, 3)).toBe(chess);
  });

  it('does not change the live game', () => {
    positionAt(chess, 1);
    expect(chess.history()).toEqual(['e4', 'e5', 'Nf3']);
  });
});
