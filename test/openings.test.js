import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { OPENING_NOTES, bookPlies, openingAt, openingNote, openingOf, positionKey } from '../src/openings.js';

function fens(moves) {
  const chess = new Chess();
  return moves.map((san) => chess.move(san).after);
}

const scotch = fens(['e4', 'e5', 'Nf3', 'Nc6', 'd4']);
const TABLE = {
  [positionKey(scotch[0])]: { eco: 'B00', name: "King's Pawn Game" },
  [positionKey(scotch[2])]: { eco: 'C40', name: "King's Knight Opening" },
  [positionKey(scotch[4])]: { eco: 'C44', name: 'Scotch Game' },
};

describe('positionKey', () => {
  it('keeps the first four FEN fields and drops the move counters', () => {
    expect(positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  });
});

describe('openingOf', () => {
  it('names the deepest named position of the game', () => {
    expect(openingOf(TABLE, scotch).name).toBe('Scotch Game');
    expect(openingOf(TABLE, scotch.slice(0, 4)).name).toBe("King's Knight Opening");
    expect(openingOf(TABLE, fens(['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'])).name).toBe('Scotch Game');
  });

  it('finds a position reached by another move order', () => {
    const transposed = fens(['Nf3', 'Nc6', 'e4', 'e5', 'd4']);
    expect(openingOf(TABLE, transposed).name).toBe('Scotch Game');
  });

  it('returns null without a table or a named position', () => {
    expect(openingOf(null, scotch)).toBeNull();
    expect(openingOf(TABLE, fens(['d4']))).toBeNull();
    expect(openingAt(TABLE, scotch[1])).toBeNull();
  });
});

describe('bookPlies', () => {
  it('ends at the last named position, past unnamed ones in between', () => {
    expect(bookPlies(TABLE, scotch)).toBe(5);
    expect(bookPlies(TABLE, fens(['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4']))).toBe(5);
    expect(bookPlies(TABLE, fens(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']))).toBe(3);
  });

  it('is 0 when the first move is not in the table', () => {
    expect(bookPlies(TABLE, fens(['d4', 'd5']))).toBe(0);
    expect(bookPlies(TABLE, [])).toBe(0);
  });
});

describe('openingNote', () => {
  it('explains a family and a variation of it', () => {
    expect(openingNote('Scotch Game')).toBe(OPENING_NOTES['Scotch Game']);
    expect(openingNote('Scotch Game: Classical Variation')).toBe(OPENING_NOTES['Scotch Game']);
    expect(openingNote('Italian Game: Evans Gambit, Mayet Defense')).toBe(OPENING_NOTES['Italian Game: Evans Gambit']);
    expect(openingNote('London System, with Be2')).toBe(OPENING_NOTES['London System']);
  });

  it('does not match a longer family or a variation of another family', () => {
    expect(openingNote("King's Gambit Accepted: Muzio Gambit")).toBe(OPENING_NOTES["King's Gambit Accepted"]);
    expect(openingNote('Caro-Kann Defense: Modern Defense')).toBe(OPENING_NOTES['Caro-Kann Defense']);
    expect(openingNote('Amar Opening')).toBeNull();
    expect(openingNote(null)).toBeNull();
  });

  it('explains every opening in one or two short sentences without notation or squares', () => {
    for (const note of Object.values(OPENING_NOTES)) {
      expect(note, note).not.toMatch(/\b[KQRBN]?[a-h][1-8]\b|O-O/);
      const sentences = note.split(/(?<=\.)\s+/);
      expect(sentences.length, note).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(22);
    }
  });
});
