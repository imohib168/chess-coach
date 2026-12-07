import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { soundFor } from '../src/sound.js';

function soundOf(fen, san) {
  const chess = new Chess(fen);
  const move = chess.move(san);
  return soundFor(move, chess);
}

describe('soundFor', () => {
  it('plays a plain move', () => {
    expect(soundOf(undefined, 'e4')).toBe('move');
  });

  it('plays a capture, including en passant', () => {
    expect(soundOf('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5')).toBe('capture');
    expect(soundOf('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6')).toBe('capture');
  });

  it('plays castling on both sides', () => {
    expect(soundOf('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O')).toBe('castle');
    expect(soundOf('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O-O')).toBe('castle');
  });

  it('plays a promotion, also when it captures', () => {
    expect(soundOf('1n5k/P7/8/8/8/8/7P/4K3 w - - 0 1', 'a8=N')).toBe('promotion');
    expect(soundOf('1n5k/P7/8/8/8/8/7P/4K3 w - - 0 1', 'axb8=N')).toBe('promotion');
  });

  it('prefers check over capture, castle and promotion', () => {
    expect(soundOf('4k3/8/8/8/8/8/8/5RK1 w - - 0 1', 'Re1+')).toBe('check');
    expect(soundOf('5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'O-O+')).toBe('check');
    expect(soundOf('7k/P7/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q+')).toBe('check');
    expect(soundOf('4k3/8/8/8/8/8/4r3/4RK2 w - - 0 1', 'Rxe2+')).toBe('check');
  });

  it('prefers game end over everything else', () => {
    expect(soundOf('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'Qh4#')).toBe('gameEnd');
    expect(soundOf('7k/8/5K2/6Q1/8/8/8/8 w - - 0 1', 'Qg6')).toBe('gameEnd');
  });
});
