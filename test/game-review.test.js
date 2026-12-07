import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { CATEGORY_LESSONS, blunderWarning, mistakeCategory, moveScore, reviewGame, topMistakes } from '../src/review.js';
import { LESSONS } from '../src/reasoning.js';

const line = (pv, scoreCp, mate = null) => ({ move: pv.split(' ')[0], scoreCp, mate, pv: pv.split(' ') });
const fenAfter = (moves) => {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return chess.fen();
};

const EXAMPLE_FEN = 'rn1qkb1r/1bpppp1n/pp5p/6p1/2BPPB2/2N2P2/PPP1N1PP/R2Q1RK1 w kq - 0 9';
const REAL = [line('f4e3 h8g8 e4e5 e7e6 d4d5 b6b5', 271), line('f4g3 f8g7 f3f4 b6b5 c4b3 e7e6', 179)];
const QD2 = line('d1d2 g5f4 g1h1 e7e6 d2f4 d7d6', -333);
const BXC7 = line('f4c7 d8c7 c4b3 e7e6 d4d5 f8g7', -293);
const QH5_FEN = fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']);

describe('moveScore', () => {
  it('scores 100 for no loss, 50 at 150 cp and 0 from a blunder up', () => {
    expect(moveScore(0)).toBe(100);
    expect(moveScore(150)).toBe(50);
    expect(moveScore(300)).toBe(0);
    expect(moveScore(100000)).toBe(0);
  });
});

describe('reviewGame', () => {
  const missedGame = [
    { ply: 1, number: 1, color: 'w', san: 'e4', fen: new Chess().fen(), uci: 'e2e4', verdict: { label: 'Best', loss: 0 }, best: line('e2e4 e7e5', 30), own: line('e2e4 e7e5', 30) },
    {
      ply: 3,
      number: 2,
      color: 'w',
      san: 'Nf3',
      fen: fenAfter(['e4', 'e5']),
      uci: 'g1f3',
      verdict: { label: 'Good', loss: 40 },
      best: line('d2d4 e5d4', 70),
      own: line('g1f3 b8c6', 30),
    },
    {
      ply: 5,
      number: 3,
      color: 'w',
      san: 'Nc3',
      fen: fenAfter(['e4', 'e5', 'Nf3', 'Qg5']),
      uci: 'b1c3',
      verdict: { label: 'Blunder', loss: 850 },
      best: line('f3g5 a7a6', 900),
      own: line('b1c3 g5g2', 50),
    },
  ];

  it('counts labels and averages the move scores into an accuracy', () => {
    const report = reviewGame(missedGame);
    expect(report.counts).toEqual({ Best: 1, Good: 1, Inaccuracy: 0, Mistake: 0, Blunder: 1 });
    expect(report.accuracy).toBe(Math.round((100 + moveScore(40) + 0) / 3));
    expect(report.analysed).toBe(3);
  });

  it('reports a missed win when their move gave a 2-point chance the player did not take', () => {
    expect(reviewGame(missedGame).moments).toEqual([
      { ply: 5, move: '3. Nc3', label: 'Blunder', missed: true, category: 'Missed a win', reason: 'You missed Nxg5: it wins their queen on g5.' },
    ]);
  });

  it('does not report a chance the player took', () => {
    const took = missedGame.map((e) => (e.ply === 5 ? { ...e, san: 'Nxg5', uci: 'f3g5', verdict: { label: 'Best', loss: 0 }, own: e.best } : e));
    expect(reviewGame(took).moments).toEqual([]);
  });

  it('does not call saving a piece they forgot to take a missed win', () => {
    const fen = fenAfter(['e4', 'e5', 'Nf3', 'Qg5', 'Nc3']);
    const report = reviewGame([
      { ply: 4, number: 2, color: 'b', san: 'Qg5', fen: fenAfter(['e4', 'e5', 'Nf3']), uci: 'd8g5', verdict: { label: 'Blunder', loss: 900 }, best: line('b8c6 f1b5', -30), own: line('d8g5 f3g5', -930) },
      { ply: 6, number: 3, color: 'b', san: 'Qh6', fen, uci: 'g5h6', verdict: { label: 'Mistake', loss: 160 }, best: line('g5g6 d2d4', -60), own: line('g5h6 d2d4', -220) },
    ]);
    expect(report.moments.map((m) => [m.move, m.missed])).toEqual([
      ['2... Qg5', false],
      ['3... Qh6', false],
    ]);
  });

  it('lists mistakes with their reason and skips inaccuracies', () => {
    const report = reviewGame([
      { ply: 15, number: 8, color: 'w', san: 'O-O', fen: EXAMPLE_FEN, uci: 'e1g1', verdict: { label: 'Inaccuracy', loss: 90 }, best: REAL[0], own: line('x', 300) },
      { ply: 17, number: 9, color: 'w', san: 'Qd2', fen: EXAMPLE_FEN, uci: 'd1d2', verdict: { label: 'Blunder', loss: 604 }, best: REAL[0], own: QD2 },
    ]);
    expect(report.moments).toEqual([
      {
        ply: 17,
        move: '9. Qd2',
        label: 'Blunder',
        missed: false,
        category: 'Ignored their threat',
        reason: 'Their pawn takes your bishop on f4, and you lose 2 points.',
      },
    ]);
  });

  it('leaves out moves not analysed yet', () => {
    const report = reviewGame([{ ply: 2, number: 1, color: 'b', san: 'e5', fen: '', uci: 'e7e5', verdict: null, best: null, own: null }]);
    expect(report).toMatchObject({ accuracy: null, analysed: 0, total: 1, moments: [] });
  });
});

describe('mistakeCategory', () => {
  it('names a move that allows mate', () => {
    expect(mistakeCategory(QH5_FEN, line('g8f6 h5f7', null, -1), line('g7g6 h5f3', 36))).toBe('Allowed checkmate');
  });

  it('names a capture that loses the exchange as a bad trade', () => {
    expect(mistakeCategory(EXAMPLE_FEN, BXC7, REAL[0])).toBe('Bad trade');
  });

  it('names a move that leaves an attacked piece where it is', () => {
    expect(mistakeCategory(EXAMPLE_FEN, QD2, REAL[0])).toBe('Ignored their threat');
  });

  it('names a move that puts a piece where it can be taken', () => {
    expect(mistakeCategory(fenAfter(['e4', 'e5', 'Nf3']), line('d8g5 f3g5', -900), line('b8c6 f1b5', -30))).toBe('Left a piece hanging');
  });

  it('names a move that allows a fork', () => {
    const fen = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5']);
    expect(mistakeCategory(fen, line('a7a6 g5f7 d8e7 f7h8', -450), line('d7d5 e4d5', 10))).toBe('Walked into a fork');
  });

  it('uses Missed a win for a missed chance and Other when nothing concrete shows', () => {
    expect(mistakeCategory(EXAMPLE_FEN, QD2, REAL[0], true)).toBe('Missed a win');
    expect(mistakeCategory(fenAfter(['e4']), line('a7a6 d2d4', -150), line('e7e5 g1f3', -30))).toBe('Other');
  });
});

describe('topMistakes', () => {
  it('counts categories over all games and adds the lesson', () => {
    const games = [
      { categories: ['Left a piece hanging', 'Walked into a fork'] },
      { categories: ['Left a piece hanging', 'Missed a win', 'Walked into a fork', 'Left a piece hanging'] },
      { categories: ['Bad trade'] },
      { categories: null },
    ];
    expect(topMistakes(games)).toEqual([
      { category: 'Left a piece hanging', count: 3, lesson: LESSONS.hanging },
      { category: 'Walked into a fork', count: 2, lesson: LESSONS.fork },
      { category: 'Missed a win', count: 1, lesson: CATEGORY_LESSONS['Missed a win'] },
    ]);
  });
});

describe('blunderWarning', () => {
  it('warns about a move that loses a piece without naming the better move', () => {
    const text = blunderWarning(EXAMPLE_FEN, 'd1d2', REAL, QD2);
    expect(text).toBe('Wait. This move lets their pawn take your bishop on f4: you lose 2 points.');
    expect(text).not.toContain('Be3');
  });

  it('warns about a move that allows mate', () => {
    expect(blunderWarning(QH5_FEN, 'g8f6', [line('g7g6 h5f3', 36)], line('g8f6 h5f7', null, -1))).toBe(
      'Wait. This move lets them checkmate you next move.',
    );
  });

  it('describes a losing capture from the exchange', () => {
    expect(blunderWarning(EXAMPLE_FEN, 'f4c7', REAL, BXC7)).toBe('Wait. This move takes their pawn on c7, but their queen takes back: you lose 3 for 1.');
  });

  it('stays quiet for the best move, a small loss and a mistake under 300 cp', () => {
    expect(blunderWarning(EXAMPLE_FEN, 'f4e3', REAL, REAL[0])).toBeNull();
    expect(blunderWarning(EXAMPLE_FEN, 'f4g3', REAL, REAL[1])).toBeNull();
    expect(blunderWarning(EXAMPLE_FEN, 'g1h1', REAL, line('g1h1 g5f4 e2f4', 0))).toBeNull();
  });

  it('does not count a mate the player was already facing', () => {
    expect(blunderWarning(QH5_FEN, 'g8f6', [line('g7g6 h5f3', null, -3)], line('g8f6 h5f7', null, -1))).toBeNull();
  });
});
