import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { fromUci, gameOverText, gameUntil, lineMoves, lineText, movePairs, takeBack, toUci } from '../src/game.js';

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

describe('lineMoves and lineText', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';

  it('numbers a line that starts with a Black move', () => {
    expect(lineText(lineMoves(fen, ['b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7']))).toBe('2... Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O');
  });

  it('stops at the first move that is not legal', () => {
    expect(lineMoves(fen, ['b8c6', 'e2e5', 'a7a6']).map((m) => m.san)).toEqual(['Nc6']);
    expect(lineText([])).toBe('');
  });
});

describe('gameUntil', () => {
  it('keeps the moves up to the ply as the new game history', () => {
    const chess = play(new Chess(), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    const next = gameUntil(chess, 3);
    expect(next.history()).toEqual(['e4', 'e5', 'Nf3']);
    expect(next.turn()).toBe('b');
    expect(next.pgn()).not.toContain('FEN');
    expect(chess.history()).toHaveLength(6);
    expect(gameUntil(chess, 0).history()).toEqual([]);
    expect(gameUntil(chess, 6).fen()).toBe(chess.fen());
  });

  it('starts from the same position as a game loaded from a FEN', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const chess = play(new Chess(fen), ['Bb5', 'a6', 'Ba4']);
    const next = gameUntil(chess, 1);
    expect(next.history({ verbose: true })[0].before).toBe(fen);
    expect(next.history()).toEqual(['Bb5']);
  });
});
