import { describe, expect, it } from 'vitest';
import { dropNotation, firstSentence, moveWords, shortQuestion, theirMoveLine } from '../src/strip.js';

describe('firstSentence', () => {
  it('keeps the first sentence only', () => {
    expect(firstSentence('They moved their knight from g8 to f6 (Nf6). It attacks your pawn on e4.')).toBe('They moved their knight from g8 to f6 (Nf6).');
  });

  it('does not stop at a decimal point', () => {
    expect(firstSentence('Declined: the bot thinks it is better here (+1.5). Play on.')).toBe('Declined: the bot thinks it is better here (+1.5).');
  });

  it('stops at a question or exclamation mark', () => {
    expect(firstSentence('Which move stops it? Look at the red arrow.')).toBe('Which move stops it?');
    expect(firstSentence('Well played! Keep going.')).toBe('Well played!');
  });

  it('returns text without an ending as it is', () => {
    expect(firstSentence('No ending here')).toBe('No ending here');
    expect(firstSentence('')).toBe('');
  });
});

describe('shortQuestion', () => {
  it('keeps a short question whole', () => {
    expect(shortQuestion('They threaten checkmate. Which move stops it?')).toBe('They threaten checkmate. Which move stops it?');
  });

  it('keeps the first sentence of a long question', () => {
    const text = 'Your pawn on e4 is attacked and not defended. Can you move it, defend it, or make a bigger threat?';
    expect(shortQuestion(text)).toBe('Your pawn on e4 is attacked and not defended.');
  });

  it('keeps a question up to the limit whole', () => {
    expect(shortQuestion('One. Two.', 9)).toBe('One. Two.');
    expect(shortQuestion('One. Two.', 8)).toBe('One.');
  });
});

describe('dropNotation', () => {
  it('drops the bracketed move at the end of a sentence', () => {
    expect(dropNotation('They moved their pawn from c7 to c6 (c6).')).toBe('They moved their pawn from c7 to c6.');
    expect(dropNotation('They castled kingside (O-O).')).toBe('They castled kingside.');
    expect(dropNotation('They took your knight on f3 with their bishop (Bxf3).')).toBe('They took your knight on f3 with their bishop.');
  });

  it('keeps brackets that are not at the end', () => {
    expect(dropNotation('They have a threat (see the red arrow). Which move stops it?')).toBe('They have a threat (see the red arrow). Which move stops it?');
    expect(dropNotation('No brackets here.')).toBe('No brackets here.');
  });
});

describe('theirMoveLine', () => {
  const fen = 'rnbqk2r/pp1pppbp/6p1/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 1 4';

  it('names their move in words and adds the short question', () => {
    expect(theirMoveLine('rnbqkbnr/pp1ppp1p/6p1/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 4', 'f8g7', 'Their bishop attacks your pawn on d4.')).toBe(
      'bishop to g7. Their bishop attacks your pawn on d4.',
    );
  });

  it('keeps only the move when nothing is asked', () => {
    expect(theirMoveLine(fen, 'e8g8')).toBe('castle kingside.');
  });
});

describe('moveWords', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  it('names the piece and the square', () => {
    expect(moveWords(start, 'b1c3')).toBe('knight to c3');
    expect(moveWords(start, 'e2e4')).toBe('pawn to e4');
  });

  it('says takes for a capture', () => {
    expect(moveWords('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', 'e4d5')).toBe('pawn takes d5');
  });

  it('names castling and promotion', () => {
    expect(moveWords('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('castle kingside');
    expect(moveWords('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1c1')).toBe('castle queenside');
    expect(moveWords('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8q')).toBe('pawn to a8 and make a queen');
  });

  it('returns null for an illegal move', () => {
    expect(moveWords(start, 'e2e5')).toBeNull();
  });
});
