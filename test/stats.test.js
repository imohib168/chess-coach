import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { CATEGORY_LESSONS } from '../src/review.js';
import { gamePhase, phaseOf, phaseStats, phaseText, progressStats, tallyText, verdictTally } from '../src/stats.js';

const phase = (fen) => {
  const chess = new Chess(fen);
  return gamePhase(chess.board(), chess.moveNumber());
};

describe('gamePhase', () => {
  it('is the opening early on with most pieces', () => {
    expect(phase(undefined)).toBe('Opening');
    expect(phase('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4')).toBe('Opening');
  });

  it('is the middlegame after move 10 or once several pieces are traded', () => {
    expect(phase('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 11')).toBe('Middlegame');
    expect(phase('r3k2r/ppp2ppp/8/3q4/3Q4/8/PPP2PPP/R3K2R w KQkq - 0 8')).toBe('Middlegame');
  });

  it('is the endgame once little material is left', () => {
    expect(phase('r5k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30')).toBe('Endgame');
    expect(phase('4k3/8/8/8/8/8/8/4K3 w - - 0 3')).toBe('Endgame');
  });
});

describe('verdictTally', () => {
  it('counts verdicts in grade order and skips missing grades', () => {
    const tally = verdictTally(['Good', 'Best', 'Mistake', 'Best', 'Best', 'Good', 'Best', 'Best']);
    expect(tally).toEqual([
      { label: 'Best', count: 5 },
      { label: 'Good', count: 2 },
      { label: 'Mistake', count: 1 },
    ]);
    expect(tallyText(tally)).toBe('5 Best, 2 Good, 1 Mistake');
  });

  it('is empty without verdicts', () => {
    expect(verdictTally([])).toEqual([]);
    expect(tallyText([])).toBe('');
  });
});

describe('progressStats', () => {
  const game = (result, color, accuracy = null, categories = []) => ({ result, color, accuracy, categories });

  it('is empty for a new player', () => {
    expect(progressStats([])).toEqual({ played: 0, recent: [], accuracy: null, analysed: 0, common: null });
  });

  it('lists the last five results, averages analysed games and finds the most common mistake', () => {
    const games = [
      game('1-0', 'w', 80, ['Left a piece hanging']),
      game('1-0', 'b', 61, ['Left a piece hanging', 'Bad trade']),
      game('1/2-1/2', 'w'),
      game('*', 'w', null),
      game('0-1', 'b', 70, ['Left a piece hanging']),
      game('0-1', 'w', 90),
    ];
    expect(progressStats(games)).toEqual({
      played: 6,
      recent: ['Won', 'Lost', 'Draw', 'Won', 'Lost'],
      accuracy: 75,
      analysed: 4,
      common: { category: 'Left a piece hanging', count: 3, lesson: CATEGORY_LESSONS['Left a piece hanging'] },
    });
  });

  it('skips unfinished games in the last results', () => {
    const games = [game('*', 'w'), game('1-0', 'w'), game('*', 'b'), game('0-1', 'w'), game('*', 'w')];
    expect(progressStats(games).recent).toEqual(['Won', 'Lost']);
    expect(progressStats([game('*', 'w')]).recent).toEqual([]);
  });
});

describe('phaseOf', () => {
  it('names the phase of the position a move was played from, as gamePhase does', () => {
    expect(phaseOf(new Chess().fen())).toBe('Opening');
    expect(phaseOf('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 11')).toBe('Middlegame');
    expect(phaseOf('8/5k2/8/8/8/8/4K3/R7 w - - 0 40')).toBe('Endgame');
  });
});

describe('phaseStats', () => {
  const v = (label, loss) => ({ label, loss });

  it('averages the move scores and counts mistakes and blunders per phase', () => {
    const stats = phaseStats([
      { phase: 'Opening', verdict: v('Best', 0) },
      { phase: 'Opening', verdict: v('Mistake', 150) },
      { phase: 'Middlegame', verdict: v('Blunder', 400) },
      { phase: 'Middlegame', verdict: v('Blunder', 300) },
      { phase: 'Middlegame', verdict: null },
    ]);
    expect(stats).toEqual([
      { phase: 'Opening', moves: 2, analysed: 2, accuracy: 75, mistakes: 1, blunders: 0 },
      { phase: 'Middlegame', moves: 3, analysed: 2, accuracy: 0, mistakes: 0, blunders: 2 },
    ]);
  });

  it('leaves out a phase without moves and has no accuracy before analysis', () => {
    expect(phaseStats([{ phase: 'Endgame', verdict: null }])).toEqual([{ phase: 'Endgame', moves: 1, analysed: 0, accuracy: null, mistakes: 0, blunders: 0 }]);
    expect(phaseStats([])).toEqual([]);
  });
});

describe('phaseText', () => {
  it('says the accuracy and the mistakes in words', () => {
    expect(phaseText({ phase: 'Opening', accuracy: 92, mistakes: 0, blunders: 0 })).toBe('Opening: 92% accuracy, no mistakes.');
    expect(phaseText({ phase: 'Middlegame', accuracy: 40, mistakes: 1, blunders: 2 })).toBe('Middlegame: 40% accuracy, 1 mistake and 2 blunders.');
    expect(phaseText({ phase: 'Endgame', accuracy: null, mistakes: 0, blunders: 0 })).toBe('Endgame: not analysed yet.');
  });
});
