import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { fromUci, gameOverText, movePairs, takeBack, toUci } from '../src/game.js';

function play(chess, moves) {
  for (const san of moves) chess.move(san);
  return chess;
}

describe('gameOverText', () => {
  it('reports checkmate with the winner', () => {
    const chess = play(new Chess(), ['f3', 'e5', 'g4', 'Qh4#']);
    expect(gameOverText(chess)).toBe('Checkmate. Black wins.');
  });

  it('reports stalemate', () => {
    expect(gameOverText(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toBe('Draw by stalemate.');
  });

  it('reports insufficient material', () => {
    expect(gameOverText(new Chess('8/8/4k3/8/8/3K4/8/8 w - - 0 1'))).toBe('Draw by insufficient material.');
  });

  it('reports threefold repetition', () => {
    const chess = play(new Chess(), ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
    expect(gameOverText(chess)).toBe('Draw by threefold repetition.');
  });

  it('reports the 50-move rule', () => {
    expect(gameOverText(new Chess('8/8/4k3/8/8/3K4/8/R7 w - - 100 80'))).toBe('Draw by the 50-move rule.');
  });

  it('returns null while the game is running', () => {
    expect(gameOverText(new Chess())).toBeNull();
  });
});

describe('takeBack', () => {
  it('undoes the bot reply and the player move', () => {
    const chess = play(new Chess(), ['e4', 'e5', 'Nf3', 'Nc6']);
    expect(takeBack(chess, 'w')).toBe(2);
    expect(chess.history()).toEqual(['e4', 'e5']);
  });

  it('undoes only the player move when the bot has not replied', () => {
    const chess = play(new Chess(), ['e4', 'e5', 'Nf3']);
    expect(takeBack(chess, 'w')).toBe(1);
    expect(chess.history()).toEqual(['e4', 'e5']);
  });

  it('does nothing when the player has not moved yet', () => {
    const chess = play(new Chess(), ['e4']);
    expect(takeBack(chess, 'b')).toBe(0);
    expect(chess.history()).toEqual(['e4']);
  });
});

describe('move helpers', () => {
  it('pairs moves by number, including a game starting with black to move', () => {
    const chess = play(new Chess('4k3/8/8/8/8/8/4P3/4K3 b - - 0 12'), ['Kd7', 'e4', 'Kc6']);
    expect(movePairs(chess)).toEqual([
      { number: 12, white: null, black: 'Kd7' },
      { number: 13, white: 'e4', black: 'Kc6' },
    ]);
  });

  it('converts between UCI and move objects', () => {
    expect(toUci({ from: 'e7', to: 'e8', promotion: 'q' })).toBe('e7e8q');
    expect(fromUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    expect(fromUci('e2e4').promotion).toBeUndefined();
  });
});
