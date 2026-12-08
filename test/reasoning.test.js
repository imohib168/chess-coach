import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  LESSONS,
  engineAgrees,
  mistakeCandidates,
  optionDetails,
  pickLesson,
  punishment,
  scoreGap,
  see,
  tutorReport,
  verdictLabel,
  verdictReport,
} from '../src/reasoning.js';
import { nullMoveFen } from '../src/coach.js';
import { lineText } from '../src/game.js';

function lastMove(fen, moves) {
  const chess = new Chess(fen);
  for (const san of moves) chess.move(san);
  return chess.history({ verbose: true }).at(-1);
}

const line = (pv, scoreCp, mate = null) => ({ move: pv.split(' ')[0], scoreCp, mate, pv: pv.split(' ') });

const EXAMPLE_GAME = ['e4', 'b6', 'd4', 'h6', 'Bc4', 'Nf6', 'Nc3', 'Nh7', 'f3', 'Bb7', 'Nge2', 'g6', 'Bf4', 'a6', 'O-O', 'g5'];
const EXAMPLE_FEN = 'rn1qkb1r/1bpppp1n/pp5p/6p1/2BPPB2/2N2P2/PPP1N1PP/R2Q1RK1 w kq - 0 9';
const REAL = [
  line('f4e3 h8g8 e4e5 e7e6 d4d5 b6b5', 271),
  line('f4e5 h8g8 e5g3 e7e6 d4d5 h6h5', 220),
  line('f4d2 e7e6 d4d5 d8e7 g1h1 f8g7', 193),
  line('f4c1 e7e6 d4d5 f8c5 g1h1 d8e7', 186),
  line('f4g3 f8g7 f3f4 b6b5 c4b3 e7e6', 179),
];
const NULL_LINES = [line('g5f4 e2f4 b8c6 g1h1 e7e6 d4d5', 396), line('b6b5 c4f7 e8f7 f4e3', 116)];
const BXC7 = line('f4c7 d8c7 c4b3 e7e6 d4d5 f8g7', -293);
const KH1 = line('g1h1 g5f4 e2f4 e7e6 d4d5 f8g7', -234);
const QD2 = line('d1d2 g5f4 g1h1 e7e6 d2f4 d7d6', -333);
const CANDIDATES = [
  { kind: 'capture', moves: ['f4c7'], line: BXC7 },
  { kind: 'ignore', moves: ['g1h1'], line: KH1 },
];

describe('see', () => {
  it('counts the whole piece for an undefended target', () => {
    const chess = new Chess('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1');
    expect(see(chess, 'd5', 'w')).toBe(3);
  });

  it('counts value minus attacker for a defended piece attacked by something cheaper', () => {
    expect(see(new Chess(EXAMPLE_FEN), 'f4', 'b')).toBe(2);
  });

  it('is not positive for an adequately defended piece', () => {
    const ruy = new Chess(lastMove(undefined, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']).after);
    expect(see(ruy, 'c6', 'w')).toBe(0);
    const chess = new Chess('4k3/8/2p5/3n4/8/8/8/3RK3 w - - 0 1');
    expect(see(chess, 'd5', 'w')).toBe(-2);
  });

  it('sees an attacker behind another one on the same line', () => {
    const chess = new Chess('3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1');
    expect(see(chess, 'd5', 'w')).toBe(3);
  });
});

describe('the example position after 8...g5', () => {
  const move = lastMove(undefined, EXAMPLE_GAME);
  const report = tutorReport(move, { real: REAL, nullMove: NULL_LINES, candidates: CANDIDATES });
  const answer = report.answer.lines.map((l) => l.text);

  it('asks a question before giving the answer', () => {
    expect(report.question).toBe('Your bishop on f4 is attacked by a pawn. Can you find a safe square for it that also attacks something?');
    expect(report.lines.map((l) => l.kind)).not.toContain('tip');
    expect(tutorReport(move, { real: REAL, nullMove: NULL_LINES }).answer).toBe('pending');
  });

  it('explains why it matters with the exchange in points', () => {
    expect(answer[0]).toBe('Why it matters');
    expect(answer[1]).toBe(
      'Their pawn on g5 (worth 1) attacks your bishop on f4 (worth 3). Your knight on e2 defends it, but if they take and you take back, you still trade 3 for 1: you lose 2 points. A piece attacked by a cheaper piece is not safe just because it is defended.',
    );
  });

  it('lists the good moves and labels Be5 as a safe square with a threat on h8', () => {
    expect(answer).toContain('Best: Be3. It moves your bishop to safety on e3 (nothing attacks it there).');
    expect(answer).toContain('Good: Be5. It moves your bishop to safety on e5 (your pawn on d4 defends it) and also attacks their rook on h8.');
    expect(answer).toContain('Also fine: Bd2. It moves your bishop to safety on d2 (your queen on d1 defends it), but it does not attack anything.');
    expect(answer.join(' ')).not.toContain('Bc1');
  });

  it('classifies Bxc7 as a tempting mistake because their queen takes back', () => {
    expect(answer).toContain('Tempting mistake: Bxc7. It takes their pawn on c7, but their queen takes back: you lose 3 for 1.');
    expect(answer).toContain('Tempting mistake: Ignoring it (for example Kh1). Their pawn takes your bishop on f4, and you lose 2 points.');
  });

  it('ends with the matching lesson and draws the best, good and tempting moves', () => {
    expect(answer.at(-1)).toBe(LESSONS.safeSquareThreat);
    expect(report.answer.arrows).toEqual([
      { from: 'f4', to: 'e3', color: 'best' },
      { from: 'f4', to: 'e5', color: 'green' },
      { from: 'f4', to: 'd2', color: 'green' },
      { from: 'f4', to: 'c7', color: 'orange' },
    ]);
  });

  it('skips a candidate that loses less than 150 cp', () => {
    const close = [{ kind: 'capture', moves: ['f4c7'], line: { ...BXC7, scoreCp: 130 } }];
    const lines = tutorReport(move, { real: REAL, nullMove: NULL_LINES, candidates: close }).answer.lines;
    expect(lines.some((l) => l.kind === 'mistake')).toBe(false);
  });

  it('puts the attacked piece grabbing a pawn first and finds quiet moves that ignore the threat', () => {
    const candidates = mistakeCandidates(EXAMPLE_FEN, REAL, NULL_LINES);
    expect(candidates[0]).toMatchObject({ kind: 'capture', moves: ['f4c7'] });
    const ignore = candidates.find((c) => c.kind === 'ignore');
    expect(ignore.moves).toContain('g1h1');
    expect(ignore.moves).not.toContain('c4d5');
    expect(candidates.length).toBeLessThanOrEqual(5);
  });
});

describe('the details of each option', () => {
  const move = lastMove(undefined, EXAMPLE_GAME);
  const options = tutorReport(move, { real: REAL, nullMove: NULL_LINES, candidates: CANDIDATES })
    .answer.lines.filter((l) => l.option)
    .map((l) => optionDetails(l.option));

  it('gives the gap to the best move in pawns', () => {
    expect(options.map((o) => o.verdict)).toEqual([
      "Best: the engine's top choice in this position.",
      'Good: about 0.5 pawns worse than the best move (Be3).',
      'Also fine: about 0.8 pawns worse than the best move (Be3).',
      'Tempting mistake: about 5.6 pawns worse than the best move (Be3).',
      'Tempting mistake: about 5.1 pawns worse than the best move (Be3).',
    ]);
  });

  it('reuses the option reason for a good move and explains what a mistake does', () => {
    expect(options[1].does).toBe('It moves your bishop to safety on e5 (your pawn on d4 defends it) and also attacks their rook on h8.');
    expect(options[3].does).toBe('It takes their pawn on c7 and also attacks their queen on d8.');
    expect(options[4].does).toBeNull();
    expect(options[0].punish).toBeNull();
  });

  it('tells how the engine line punishes a mistake', () => {
    expect(options[3].punish).toBe('They answer Qxc7, taking back on c7: you lose 3 for 1.');
    expect(options[4].punish).toBe('They answer gxf4: it takes your bishop on f4, because their pawn is worth less than your bishop. In the end you lose 2 points.');
  });

  it('writes the expected line with move numbers', () => {
    expect(lineText(options[0].moves)).toBe('9. Be3 Rg8 10. e5 e6 11. d5 b5');
    expect(lineText(options[4].moves)).toBe('9. Kh1 gxf4 10. Nxf4 e6 11. d5 Bg7');
  });

  it('says when nothing defends the piece they take', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(punishment(fen, line('a7a6 f3e5 d8e7 e5f3', -120))).toBe('They answer Nxe5: it wins your pawn on e5, because nothing defends it. In the end you lose 1 point.');
  });

  it('names checkmate and stays silent when the line shows nothing concrete', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3';
    expect(punishment('rnbqkbnr/pppp1ppp/8/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3', line('g8e7 f3f7', null, -1))).toBe('They answer Qxf7#: checkmate.');
    expect(punishment(fen, line('d1f3 g8f6 b1c3 b8c6', 10))).toBeNull();
  });

  it('compares mates as well as scores', () => {
    const fen = EXAMPLE_FEN;
    expect(scoreGap(fen, line('f4d2', null, -3), line('f4e3', 50))).toBe('it lets them force checkmate, and the best move (Be3) does not');
    expect(scoreGap(fen, line('f4d2', 900), line('f4e3', null, 2))).toBe('the best move (Be3) forces checkmate and this one does not');
    expect(scoreGap(fen, line('f4d2', 150), line('f4e3', 250))).toBe('about 1 pawn worse than the best move (Be3)');
    expect(scoreGap(fen, line('f4d2', 248), line('f4e3', 250))).toBe('about as good as the best move (Be3)');
  });
});

describe('numbers only when the engine agrees', () => {
  const move = lastMove(undefined, EXAMPLE_GAME);
  const why = (nullMove) => tutorReport(move, { real: REAL, nullMove, candidates: [] }).answer.lines[1].text;

  it('agrees when the threat line takes on the square and the material matches', () => {
    expect(engineAgrees(nullMoveFen(EXAMPLE_FEN), NULL_LINES, REAL, 'f4', 2)).toBe(true);
  });

  it('drops the number when the engine has no capture there', () => {
    const text = why([line('b6b5 c4f7 e8f7 f4e3', 116)]);
    expect(text).toBe(
      'Their pawn on g5 (worth 1) attacks your bishop on f4 (worth 3). Your knight on e2 defends it, but their pawn is worth less than your bishop. A piece attacked by a cheaper piece is not safe just because it is defended.',
    );
    expect(text).not.toMatch(/lose \d/);
  });

  it('drops the number when the engine says taking does not gain', () => {
    expect(why([line('g5f4 e2f4 b8c6 g1h1', -300)])).not.toMatch(/lose \d/);
  });

  it('drops the number when the played-out material differs by more than a point', () => {
    const fen = nullMoveFen(EXAMPLE_FEN);
    const greedy = [line('g5f4 c3d5 b7d5 g1h1', 700)];
    expect(engineAgrees(fen, greedy, REAL, 'f4', 2)).toBe(false);
    expect(why(greedy)).not.toMatch(/lose \d/);
  });
});

describe('verdicts', () => {
  it('labels the centipawn loss at the thresholds', () => {
    expect([0, 20, 21, 60, 61, 149, 150, 299, 300].map((loss) => verdictLabel(loss))).toEqual([
      'Best',
      'Best',
      'Good',
      'Good',
      'Inaccuracy',
      'Inaccuracy',
      'Mistake',
      'Mistake',
      'Blunder',
    ]);
    expect(verdictLabel(0, true)).toBe('Blunder');
  });

  it('praises the best move and names what a better move adds', () => {
    expect(verdictReport(EXAMPLE_FEN, 'f4e3', REAL, REAL[0]).text).toBe(
      'Your move Be3: Best. It moves your bishop to safety on e3 (nothing attacks it there).',
    );
    const bg3 = verdictReport(EXAMPLE_FEN, 'f4g3', REAL, REAL[4]);
    expect(bg3.label).toBe('Inaccuracy');
    expect(bg3.text).toBe('Your move Bg3: Inaccuracy. It moves your bishop to safety on g3 (your pawn on h2 defends it). Be3 was better.');
    const better = [REAL[1], REAL[4]];
    expect(verdictReport(EXAMPLE_FEN, 'f4g3', better, { ...REAL[4], scoreCp: 180 }).text).toBe(
      'Your move Bg3: Good. It moves your bishop to safety on g3 (your pawn on h2 defends it). Be5 was better: it also attacks their rook on h8.',
    );
  });

  it('explains a mistake from the engine line', () => {
    const report = verdictReport(EXAMPLE_FEN, 'd1d2', REAL, QD2);
    expect(report.label).toBe('Blunder');
    expect(report.text).toBe(
      'Your move Qd2: Blunder. Their pawn takes your bishop on f4, and you lose 2 points. Be3 was best: it moves your bishop to safety on e3 (nothing attacks it there).',
    );
    expect(verdictReport(EXAMPLE_FEN, 'f4c7', REAL, BXC7).text).toContain('It takes their pawn on c7, but their queen takes back: you lose 3 for 1.');
  });

  it('calls a move that allows mate a blunder', () => {
    const fen = lastMove(undefined, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']).after;
    const lines = [line('g7g6 h5f3 g8f6', 36)];
    const report = verdictReport(fen, 'g8f6', lines, line('g8f6 h5f7', null, -1));
    expect(report.label).toBe('Blunder');
    expect(report.text).toContain('It lets them checkmate you next move.');
  });
});

describe('pickLesson', () => {
  const base = { inCheck: false, mate: false, fork: null, threat: null, good: [], mistakes: [], opening: false, ahead: false, defendedOnly: false };
  const option = (...tags) => ({ parts: tags.map((tag) => ({ tag, text: tag })) });
  const cheaper = { piece: { type: 'b' }, attackers: [{ type: 'p' }], defenders: [{ type: 'n' }] };

  it('puts check, mate and forks first', () => {
    expect(pickLesson({ ...base, inCheck: true, mate: true })).toBe(LESSONS.check);
    expect(pickLesson({ ...base, mate: true })).toBe(LESSONS.mate);
    expect(pickLesson({ ...base, fork: [] })).toBe(LESSONS.fork);
  });

  it('picks the lesson for an attacked piece', () => {
    expect(pickLesson({ ...base, threat: cheaper, good: [option('safe'), option('safe', 'threat')] })).toBe(LESSONS.safeSquareThreat);
    expect(pickLesson({ ...base, threat: cheaper, good: [option('safe')] })).toBe(LESSONS.cheaperAttacker);
    const loose = { piece: { type: 'n' }, attackers: [{ type: 'b' }], defenders: [] };
    const grab = { reason: { gave: 3, got: 1 } };
    expect(pickLesson({ ...base, threat: loose, good: [option('safe')], mistakes: [grab] })).toBe(LESSONS.pieceForPawn);
    expect(pickLesson({ ...base, threat: loose, good: [option('safe')] })).toBe(LESSONS.hanging);
  });

  it('picks a quiet-position lesson from the best move', () => {
    expect(pickLesson({ ...base, good: [option('castle')] })).toBe(LESSONS.castle);
    expect(pickLesson({ ...base, opening: true, good: [option('develop')] })).toBe(LESSONS.develop);
    expect(pickLesson({ ...base, defendedOnly: true, good: [option('develop')], opening: true })).toBe(LESSONS.defended);
    const trade = { parts: [{ tag: 'capture', text: 'trades: it takes their rook on d8 and they take back' }] };
    expect(pickLesson({ ...base, ahead: true, good: [trade] })).toBe(LESSONS.tradeAhead);
    expect(pickLesson({ ...base, good: [option('solid')] })).toBe(LESSONS.checksCapturesThreats);
  });
});

describe('other situations', () => {
  it('uses a guiding question when nothing is threatened', () => {
    const move = lastMove(undefined, ['e4', 'h5']);
    const report = tutorReport(move, {
      real: [line('d2d4 d7d5', 90), line('g1f3 d7d5', 80)],
      nullMove: [line('g8f6 b1c3', -60)],
    });
    expect(report.question).toBe('Before you move, check: can you give a check, make a capture, or create a threat?');
    expect(report.lines.map((l) => l.text)).toContain('No direct threat.');
  });

  it('says why a defended piece is safe for now', () => {
    const move = lastMove(undefined, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    const report = tutorReport(move, {
      real: [line('g8f6 e1g1', -23), line('a7a6 b5a4', -30)],
      nullMove: [line('e1g1 g8e7', 87)],
      candidates: [],
    });
    expect(report.question).toBe('Their bishop attacks your knight on c6. Is it really in danger? Count who attacks it and who defends it.');
    expect(report.answer.lines[1].text).toBe(
      'Their bishop on b5 attacks your knight on c6, but it is safe for now: your pawn on b7 defends it, so if they take, you take back and it is an even trade.',
    );
    expect(report.answer.lines.at(-1).text).toBe(LESSONS.defended);
  });

  it('offers a natural move that walks into mate as the ignoring mistake', () => {
    const fen = lastMove(undefined, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']).after;
    const real = [line('g7g6 h5f3', 36), line('d8e7 g1f3', 22), line('g8h6 d2d3', -7)];
    const candidates = mistakeCandidates(fen, real, [line('h5f7', null, 1)]);
    expect(candidates[0]).toMatchObject({ kind: 'ignore', line: { move: 'g8f6', mate: -1, pv: ['g8f6', 'h5f7'] } });
  });

  it('describes a fork threat before it happens', () => {
    const move = lastMove(undefined, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5']);
    const report = tutorReport(move, {
      real: [line('d7d5 e4d5 c6a5', 12), line('f8c5 g5f7 c5f2', -98)],
      nullMove: [line('g5f7 f6e4 f7d8', 552), line('c4f7 e8e7 f7b3', 264)],
      candidates: [],
    });
    expect(report.question).toBe('If their knight goes to f7, it attacks two of your pieces at once. Which move stops that?');
    expect(report.answer.lines[1].text).toBe(
      'If their knight goes to f7, it attacks your queen on d8 and your rook on h8 at once. That is a fork (one piece attacks two): you could save only one.',
    );
    expect(report.answer.lines.at(-1).text).toBe(LESSONS.fork);
  });

  it('keeps the old report while the engine is pending or unavailable', () => {
    const move = lastMove(undefined, EXAMPLE_GAME);
    expect(tutorReport(move, 'pending').question).toBeUndefined();
    expect(tutorReport(move, 'unavailable').lines.at(-1).kind).toBe('note');
  });
});
