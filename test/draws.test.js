import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { botOffersDraw, drawKind, drawOfferReply, drawnText, escapeKind, fiftyMoveNote, isDrawnPosition, lineDraw, makesThreefold } from '../src/draws.js';
import { LESSONS, mistakeCandidates, pickLesson, tutorOptions, verdictReport } from '../src/reasoning.js';
import { CATEGORY_LESSONS, blunderWarning, reviewGame, topMistakes } from '../src/review.js';

const line = (pv, scoreCp, mate = null) => ({ move: pv.split(' ')[0], scoreCp, mate, pv: pv.split(' ') });

const ROOKS = 'r7/8/4k3/8/8/8/4K3/R7 w - - 10 45';
// White is a queen and a rook down but Qe8+, Kh7, Qe4+, Kg8 keeps checking.
const PERPETUAL_FEN = '6k1/3Q1pp1/8/8/q7/rr6/6PP/7K w - - 0 40';
const PERPETUAL = line('d7e8 g8h7 e8e4 h7g8 e4e8', 0);
// White is losing, but Rf1+ Kxf1 leaves the white king with no legal moves.
const STALEMATE_FEN = '8/q7/8/8/8/7p/5k1P/R6K w - - 0 50';
const STALEMATE_TRICK = line('a1f1 f2f1', 0);
// White wins with Qe8#, but the natural Qf7 leaves Black no legal moves.
const KQK_FEN = '7k/4Q3/6K1/8/8/8/8/8 w - - 0 60';
const MATE = line('e7e8', null, 1);

describe('drawOfferReply', () => {
  it('declines before 30 full moves whatever the score', () => {
    expect(drawOfferReply('r7/8/4k3/8/8/8/4K3/R7 w - - 0 30', 0)).toEqual({ accepted: false, reason: 'Declined: too early to agree a draw.' });
  });

  it('accepts a level position from move 31 on', () => {
    expect(drawOfferReply('r7/8/4k3/8/8/8/4K3/R7 w - - 0 31', -50).accepted).toBe(true);
    expect(drawOfferReply(ROOKS, 20).accepted).toBe(true);
  });

  it('declines when the bot is better and says by how much', () => {
    expect(drawOfferReply(ROOKS, 180)).toEqual({ accepted: false, reason: 'Declined: the bot thinks it is better here (+1.8).' });
    expect(drawOfferReply(ROOKS, 99990).reason).toBe('Declined: the bot thinks it is better here (it sees a forced checkmate).');
  });

  it('accepts when the player is better at any move number', () => {
    expect(drawOfferReply(ROOKS, -120)).toEqual({
      accepted: true,
      reason: 'Accepted: the bot thinks you are better here (+1.2 for you). When you are winning, play on instead of offering a draw.',
    });
    expect(drawOfferReply('r7/8/4k3/8/8/8/4K3/R7 w - - 0 10', -300).accepted).toBe(true);
  });

  it('declines when there is no score', () => {
    expect(drawOfferReply(ROOKS, null).accepted).toBe(false);
  });
});

describe('botOffersDraw', () => {
  const level = [10, -5, 0, 20, -10, 5];

  it('offers in a level, equal, queenless endgame after 40 moves', () => {
    expect(botOffersDraw(ROOKS, level)).toBe(true);
  });

  it('needs six level scores', () => {
    expect(botOffersDraw(ROOKS, level.slice(1))).toBe(false);
    expect(botOffersDraw(ROOKS, [10, -5, 0, 40, -10, 5])).toBe(false);
    expect(botOffersDraw(ROOKS, [10, -5, 0, undefined, -10, 5])).toBe(false);
  });

  it('does not offer too early, with queens, unequal or too much material', () => {
    expect(botOffersDraw('r7/8/4k3/8/8/8/4K3/R7 w - - 0 40', level)).toBe(false);
    expect(botOffersDraw('q7/8/4k3/8/8/8/4K3/Q7 w - - 0 45', level)).toBe(false);
    expect(botOffersDraw('r7/8/4k3/8/8/8/4K3/RB6 w - - 0 45', level)).toBe(false);
    expect(botOffersDraw('rr6/8/4k3/8/8/8/4K3/RR6 w - - 0 45', level)).toBe(false);
  });

  it('waits 15 moves after its last offer', () => {
    expect(botOffersDraw(ROOKS, level, 40)).toBe(false);
    expect(botOffersDraw(ROOKS, level, 29)).toBe(true);
  });
});

describe('fiftyMoveNote', () => {
  it('counts the moves left once fewer than 20 remain', () => {
    expect(fiftyMoveNote('r7/8/4k3/8/8/8/4K3/R7 w - - 70 80')).toBe('Draw by the 50-move rule in 15 moves (no capture or pawn move yet).');
    expect(fiftyMoveNote('r7/8/4k3/8/8/8/4K3/R7 b - - 99 80')).toBe('Draw by the 50-move rule in 1 move (no capture or pawn move yet).');
  });

  it('stays quiet with 20 or more moves left', () => {
    expect(fiftyMoveNote('r7/8/4k3/8/8/8/4K3/R7 w - - 60 80')).toBeNull();
    expect(fiftyMoveNote(ROOKS)).toBeNull();
  });
});

describe('isDrawnPosition', () => {
  it('recognises rook against rook without pawns when the engine agrees for 4 plies', () => {
    expect(isDrawnPosition(ROOKS, [0, 12, -8, 0])).toBe(true);
    expect(drawnText('r7/8/4k3/8/8/8/4K3/R7 w - - 70 80')).toBe(
      'This is a draw with correct play. You can offer a draw, repeat moves, or wait for the 50-move rule (15 moves left).',
    );
  });

  it('does not claim a draw when the engine sees an advantage or the scores are missing', () => {
    expect(isDrawnPosition(ROOKS, [0, 12, -8, 150])).toBe(false);
    expect(isDrawnPosition(ROOKS, [0, 60, -8, 0])).toBe(false);
    expect(isDrawnPosition(ROOKS, [0])).toBe(false);
  });

  it('does not claim a draw with a pawn on the board', () => {
    expect(isDrawnPosition('r7/8/4k3/8/4P3/8/4K3/R7 w - - 0 50', [200, 210, 190, 200])).toBe(false);
    expect(isDrawnPosition('r7/8/4k3/8/4P3/8/4K3/R7 w - - 0 50', [0, 0, 0, 0])).toBe(false);
  });

  it('needs only the current score for a lone minor piece each', () => {
    expect(isDrawnPosition('8/8/4k3/3n4/8/2B5/4K3/8 w - - 0 50', [5])).toBe(true);
  });
});

describe('lineDraw and drawKind', () => {
  it('labels a line of checks as a perpetual', () => {
    expect(lineDraw(PERPETUAL_FEN, PERPETUAL.pv, 'w')).toBe('perpetual');
    expect(drawKind(PERPETUAL_FEN, PERPETUAL, 'w')).toBe('perpetual');
  });

  it('labels a line that ends in stalemate', () => {
    expect(drawKind(STALEMATE_FEN, STALEMATE_TRICK, 'w')).toBe('stalemate');
  });

  it('labels a repeated position', () => {
    expect(lineDraw(ROOKS, ['a1b1', 'a8b8', 'b1a1', 'b8a8'], 'w')).toBe('repetition');
  });

  it('ignores a line the engine does not score as level', () => {
    expect(drawKind(PERPETUAL_FEN, { ...PERPETUAL, scoreCp: -400 }, 'w')).toBeNull();
    expect(drawKind(ROOKS, line('a1a2 a8a7', 0), 'w')).toBeNull();
  });
});

describe('drawing ideas for a losing player', () => {
  it('names a perpetual check in the options and teaches it', () => {
    const { good } = tutorOptions(PERPETUAL_FEN, [PERPETUAL], [], true);
    expect(`${good[0].label}: ${good[0].san}. ${good[0].text}`).toBe('Best: Qe8+. It starts a perpetual check (checking forever): the game ends in a draw.');
    expect(pickLesson({ good, mistakes: [] })).toBe(LESSONS.saveDraw);
  });

  it('names a stalemate trick', () => {
    const { good } = tutorOptions(STALEMATE_FEN, [STALEMATE_TRICK], [], true);
    expect(good[0].text).toBe('It leads to stalemate (a player with no legal moves who is not in check): the game ends in a draw.');
  });

  it('describes the move normally when the player is not losing', () => {
    const { good } = tutorOptions(PERPETUAL_FEN, [PERPETUAL], [], false);
    expect(good[0].text).not.toContain('perpetual');
  });
});

describe('stalemate warnings for a winning player', () => {
  it('warns before a stalemating move', () => {
    expect(blunderWarning(KQK_FEN, 'e7f7', [MATE], line('e7f7', 0))).toBe('Careful: this move leaves them no legal moves. That is stalemate, and the game is a draw.');
  });

  it('calls it out in the verdict', () => {
    const verdict = verdictReport(KQK_FEN, 'e7f7', [MATE], line('e7f7', 0));
    expect(verdict.label).toBe('Blunder');
    expect(verdict.text).toContain('Careful: this move leaves them no legal moves. That is stalemate, and the game is a draw.');
  });

  it('warns about a third repetition even when the engine scores it as winning', () => {
    const best = line('a1a7 e6d6', 500);
    expect(blunderWarning(ROOKS, 'a1a2', [best], line('a1a2 a8a7', 480), true)).toBe('Careful: this move repeats the position for the third time. That is a draw by repetition.');
    expect(verdictReport(ROOKS, 'a1a2', [best], line('a1a2 a8a7', 480), true).label).toBe('Blunder');
    expect(blunderWarning(ROOKS, 'a1a2', [best], line('a1a2 a8a7', 480), false)).toBeNull();
  });

  it('lists the stalemating move as a tempting mistake', () => {
    const candidates = mistakeCandidates(KQK_FEN, [MATE], null);
    expect(candidates[0]).toMatchObject({ kind: 'stalemate', moves: ['e7f7'] });
    const { mistakes } = tutorOptions(KQK_FEN, [MATE], candidates);
    expect(mistakes[0].san).toBe('Qf7');
    expect(mistakes[0].reason.text).toBe('it leaves them no legal moves. That is stalemate, and the game is a draw');
  });

  it('only counts an escape when the player was winning', () => {
    expect(escapeKind(KQK_FEN, 'e7f7', line('e7e8', 200), line('e7f7', 0))).toBeNull();
  });
});

describe('makesThreefold', () => {
  it('finds the third occurrence of a position', () => {
    const chess = new Chess();
    for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) chess.move(san);
    const history = chess.history({ verbose: true });
    const fens = [history[0].before, ...history.map((m) => m.after)];
    const last = chess.move('Ng8');
    expect(makesThreefold(fens, last.after)).toBe(true);
    expect(makesThreefold(fens.slice(0, 4), last.after)).toBe(false);
  });
});

describe('draw mistake categories', () => {
  const escaped = {
    ply: 1,
    number: 60,
    color: 'w',
    san: 'Qf7',
    fen: KQK_FEN,
    uci: 'e7f7',
    verdict: { label: 'Blunder', loss: 99999 },
    best: MATE,
    own: line('e7f7', 0),
  };
  const missedDraw = {
    ply: 3,
    number: 40,
    color: 'w',
    san: 'h3',
    fen: PERPETUAL_FEN,
    uci: 'h2h3',
    verdict: { label: 'Blunder', loss: 800 },
    best: PERPETUAL,
    own: line('h2h3 b3b1 h1h2', -800),
  };

  it('names a stalemate while winning Let them escape', () => {
    const [moment] = reviewGame([escaped]).moments;
    expect(moment.category).toBe('Let them escape');
    expect(moment.reason).toBe('It leaves them no legal moves. That is stalemate, and the game is a draw.');
  });

  it('names a lost position thrown back after a perpetual was there Missed a draw', () => {
    const [moment] = reviewGame([missedDraw]).moments;
    expect(moment.category).toBe('Missed a draw');
    expect(moment.reason).toBe('You missed Qe8+: it starts a perpetual check (checking forever): the game ends in a draw.');
  });

  it('shows both in the most common mistakes with their lessons', () => {
    expect(topMistakes([{ categories: ['Missed a draw', 'Let them escape', 'Missed a draw'] }])).toEqual([
      { category: 'Missed a draw', count: 2, lesson: CATEGORY_LESSONS['Missed a draw'] },
      { category: 'Let them escape', count: 1, lesson: CATEGORY_LESSONS['Let them escape'] },
    ]);
    expect(CATEGORY_LESSONS['Missed a draw']).toBe(LESSONS.saveDraw);
    expect(CATEGORY_LESSONS['Let them escape']).toBe(LESSONS.escape);
  });
});
