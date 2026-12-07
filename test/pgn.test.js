import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gamePgn, gameResult, parsePgn, playerNames, resultFor } from '../src/pgn.js';

const PGN = '[Event "Club"]\n[White "Ann"]\n[Black "?"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 0-1';

describe('parsePgn', () => {
  it('loads the moves and the tags', () => {
    const { chess, headers, error } = parsePgn(PGN);
    expect(error).toBeUndefined();
    expect(chess.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']);
    expect(playerNames(headers)).toEqual({ w: 'Ann', b: 'Black' });
    expect(gameResult(chess, headers)).toBe('0-1');
  });

  it('names an illegal move', () => {
    expect(parsePgn('1. e4 e5 2. Ke3').error).toBe('This PGN has an illegal move: Ke3.');
  });

  it('rejects text that is not PGN', () => {
    expect(parsePgn('1. e4 e5 2. Nf9').error).toBe('This is not a valid PGN. Check that the whole game was copied.');
    expect(parsePgn('   ').error).toBe('Paste a game in PGN format first.');
    expect(parsePgn('[White "Ann"]\n\n*').error).toBe('This PGN has no moves.');
  });
});

describe('results', () => {
  it('reads checkmate from the board before the Result tag', () => {
    const chess = new Chess();
    for (const san of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(san);
    expect(gameResult(chess, { Result: '*' })).toBe('0-1');
    expect(gameResult(new Chess(), {})).toBe('*');
  });

  it('describes the result for the player', () => {
    expect(resultFor('1-0', 'w')).toBe('Won');
    expect(resultFor('1-0', 'b')).toBe('Lost');
    expect(resultFor('0-1', 'b')).toBe('Won');
    expect(resultFor('1/2-1/2', 'w')).toBe('Draw');
    expect(resultFor('*', 'w')).toBe('Unfinished');
  });

  it('writes a PGN with the given tags that loads back', () => {
    const chess = new Chess();
    for (const san of ['e4', 'e5']) chess.move(san);
    const pgn = gamePgn(chess, { White: 'You', Black: 'Bot (~800)', Result: '*' });
    const back = parsePgn(pgn);
    expect(back.chess.history()).toEqual(['e4', 'e5']);
    expect(playerNames(back.headers)).toEqual({ w: 'You', b: 'Bot (~800)' });
  });
});
