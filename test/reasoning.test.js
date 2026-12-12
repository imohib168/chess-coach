import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  LESSONS,
  engineAgrees,
  lossReason,
  mistakeCandidates,
  moveReasons,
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

describe('plain-language option details', () => {
  const fenAfter = (moves) => lastMove(undefined, moves).after;
  const ITALIAN = fenAfter(['e4', 'e5', 'Nf3', 'Nc6']);
  const BB5 = line('f1b5 a7a6 b5a4 g8f6 e1g1 f8e7', 30);
  const QH4 = fenAfter(['e4', 'e5', 'Nf3', 'Qh4']);
  const NXH4 = line('f3h4 d7d5 e4d5 g7g5 h4f5 c8f5', 820);
  const SCHOLAR = fenAfter(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5']);
  const G6 = line('g7g6 h5d1 g8f6 b1c3 f8g7', 20);
  const MATE_IN_ONE = fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']);
  const CASTLE = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6']);
  const cases = [
    { name: 'a developing move', option: { label: 'Best', fen: ITALIAN, line: BB5, best: BB5 } },
    { name: 'a capture that wins material', option: { label: 'Best', fen: QH4, line: NXH4, best: NXH4 } },
    { name: 'a move that stops a checkmate threat', option: { label: 'Best', fen: SCHOLAR, line: G6, best: G6 } },
    { name: 'castling', option: { label: 'Good', fen: CASTLE, line: line('e1g1 e8g8 a2a4 a7a6', 20), best: line('a2a4 e8g8 e1g1 a7a6', 30) } },
    { name: 'checkmate', option: { label: 'Best', fen: MATE_IN_ONE, line: line('h5f7', null, 1), best: line('h5f7', null, 1) } },
    { name: 'a capture that hangs the piece', option: { label: 'Tempting mistake', fen: ITALIAN, line: line('f3e5 c6e5 d2d4 e5g6', -330), best: BB5 } },
    {
      name: 'a move that ignores checkmate',
      option: { label: 'Tempting mistake', fen: SCHOLAR, line: line('g8f6 h5f7', null, -1), best: G6, kind: 'ignore' },
    },
  ].map((c) => ({ ...c, details: optionDetails(c.option) }));
  // Notation is a piece letter with a square, a pawn capture, castling, a move number, or a bare square;
  // a square is fine right after a piece name, since the board shows its coordinates.
  const notation = (text) =>
    /\b[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|\b[a-h]x[a-h][1-8]|O-O|\b\d+\.\s|\b[a-h][1-8][+#=]/.test(text) ||
    text.replace(/\b(pawn|knight|bishop|rook|queen|king)( to safety)? (on|to) [a-h][1-8]\b/g, '').match(/\b[a-h][1-8]\b/) !== null;
  const sentences = (text) => text.split(/(?<=[.?!])\s+/);

  it.each(cases)('has short plain parts for $name', ({ details }) => {
    expect(details.why.length).toBeGreaterThan(0);
    expect(details.why.length).toBeLessThanOrEqual(3);
    for (const text of [details.verdict, ...details.why, details.ahead, details.remember]) {
      expect(text, text).toBeTruthy();
      expect(notation(text), text).toBe(false);
      expect(text).not.toContain('\u2014');
      for (const s of sentences(text)) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(20);
    }
    expect(sentences(details.ahead).length).toBeLessThanOrEqual(2);
  });

  it('tells each case in its own words', () => {
    const [develop, capture, stop, castle, mate, hangs, ignores] = cases.map((c) => c.details);
    expect(develop.why).toEqual(['It brings your bishop into play.', 'It also clears the last piece between your king and rook, so you can castle soon.']);
    expect(develop.ahead).toBe('They will probably move their pawn to a6 to attack your bishop on b5. Then you can move your bishop to a4 to get it out of danger.');
    expect(develop.remember).toBe('Bring out your knights and bishops before you move the same piece twice.');
    expect(capture.why).toEqual(['It wins their queen on h4.']);
    expect(capture.remember).toBe(LESSONS.undefended);
    expect(stop.why).toEqual(['It stops their checkmate threat.', 'It also protects your pawn on f7, which was in danger.']);
    expect(stop.ahead).toBe('They will probably move their queen to d1 to get it out of danger. Then you can move your knight to f6 to attack their pawn on e4.');
    expect(stop.remember).toBe(LESSONS.mate);
    expect(castle.why).toEqual(['It castles: your king hides behind its pawns and your rook can join the game.']);
    expect(castle.ahead).toBe('They will probably castle to keep their king safe.');
    expect(castle.remember).toBe(LESSONS.castle);
    expect(mate.why[0]).toBe('It is checkmate: you win the game.');
    expect(mate.ahead).toBe('The game is over. Before every move, look for a check like this one.');
    expect(hangs.why).toEqual(['It takes their pawn on e5.', 'But your knight on e5 is not safe there: they can take it back.']);
    expect(hangs.ahead).toBe('If you play this, they will take back with their knight. You give your knight for a pawn.');
    expect(hangs.remember).toBe(LESSONS.pieceForPawn);
    expect(ignores.verdict).toBe('Tempting mistake: it lets them force checkmate, and the best move does not.');
    expect(ignores.why.at(-1)).toBe('But it ignores their checkmate threat.');
    expect(ignores.ahead).toBe('If you play this, they will take your pawn on f7 with their queen. That is checkmate.');
    expect(ignores.remember).toBe('Before every move, ask: can they give checkmate next?');
  });

  it('names a quiet reply in words, not notation', () => {
    const fen = fenAfter(['e4', 'e5', 'Bc4']);
    expect(lossReason(fen, line('a7a6 d1h5 b7b6 h5f7', -300)).text).toBe('after they move their queen to h5, you lose 1 point');
  });

  it('keeps the moves for "Show the moves"', () => {
    expect(lineText(cases[0].details.moves)).toBe('3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7');
  });

  // A reported game: White is a rook up, no move has a concrete point and the engine's top three are close.
  describe('a quiet position with no concrete reason (after 13...h4)', () => {
    const GAME = ['e4', 'g6', 'd4', 'h5', 'Bc4', 'a6', 'Nf3', 'Bh6', 'Bxh6', 'b5', 'Bd5', 'Nxh6', 'Bxa8', 'g5', 'Bd5', 'e6', 'Bb3', 'd6', 'Nbd2', 'f5', 'Ng1', 'Nc6', 'c3', 'd5', 'e5', 'h4'];
    const move = lastMove(undefined, GAME);
    const real = [line('d1c1 c6e5 d4e5 g5g4 g1e2 c7c5 h2h3 c8b7', 700), line('d1e2 c6e5 d4e5 h4h3', 690), line('h2h3 g5g4 b3c2 c6e5', 680)];
    const nullMove = [line('h4h3 g2g3 c6e5 d4e5', -667), line('c6e5 d4e5 g5g4 h2h3', -677), line('g5g4 b3c2 d8g5', -678)];
    const good = tutorReport(move, { real, nullMove, candidates: [] }).answer.lines.filter((l) => l.kind === 'good');
    const [qc1, qe2, h3] = good.map((l) => ({ text: l.text, ...optionDetails(l.option) }));

    it('is the position from the report', () => {
      expect(move.after).toBe('2bqk2r/2p5/p1n1p2n/1p1pPpp1/3P3p/1BP5/PP1N1PPP/R2QK1NR w KQk - 0 14');
    });

    it('says honestly when it cannot name a reason, in the card and in Why', () => {
      expect(qc1.text).toBe('Best: Qc1. The engine prefers this for a deeper reason.');
      expect(qc1.why).toEqual(['The engine prefers this for a deeper reason. Compare it with the other options on the board.']);
      for (const o of [qc1, qe2, h3]) expect([o.text, ...o.why].join(' ')).not.toContain('keeps all your pieces safe');
    });

    it('names a real reason when there is one', () => {
      expect(qe2.text).toBe('Good: Qe2. It clears the way to castle.');
      expect(qe2.why).toEqual(['It clears the last piece between your king and rook, so you can castle soon.']);
      expect(qe2.remember).toBe(LESSONS.castle);
    });

    it('tells the line ahead with who takes back and what it gives', () => {
      expect(qc1.ahead).toBe('If they take your pawn on e5 with their knight, your pawn on d4 takes it back. You win a knight for a pawn.');
      expect(h3.ahead).toBe('Their most likely reply is to move their pawn to g4, which attacks your pawn on h3.');
      for (const o of [qc1, qe2, h3]) {
        for (const text of [...o.why, o.ahead, o.remember]) {
          expect(notation(text), text).toBe(false);
          for (const s of sentences(text)) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(20);
        }
      }
    });
  });

  it('drops a step of the line that has no reason', () => {
    const details = optionDetails({ label: 'Good', fen: CASTLE, line: line('e1g1 e8g8 a2a4 a7a6', 20), best: line('e1g1 e8g8 a2a4 a7a6', 20) });
    expect(details.ahead).toBe('They will probably castle to keep their king safe.');
  });
});

describe('more reasons a quiet move is good', () => {
  const fenAfter = (...moves) => lastMove(undefined, moves).after;
  const why = (fen, pv, nullLines) => optionDetails({ label: 'Good', fen, line: line(pv, 30), best: line(pv, 30), parts: moveReasons(fen, line(pv, 30), nullLines) });
  const PIN = fenAfter('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'd6', 'Nc3', 'Bg4');

  it('frees a pinned piece, but not when the piece behind stays on the line', () => {
    const be2 = why(PIN, 'c4e2 g8f6 d2d3');
    expect(be2.why).toEqual(['It frees your knight on f3: it was stuck shielding your queen on d1 from their bishop on g4.']);
    expect(be2.remember).toContain('pinned piece');
    expect(why(PIN, 'd1e2 g8f6 h2h3').why[0]).not.toContain('frees');
  });

  it('clears the way to castle and connects the rooks', () => {
    expect(why(fenAfter('e4', 'e5', 'Bc4', 'Nc6'), 'g1f3 g8f6 d2d3').why).toEqual([
      'It brings your knight into play.',
      'It also clears the last piece between your king and rook, so you can castle soon.',
    ]);
    const rooks = why('r2q1rk1/ppp2ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPP2PPP/R2Q1RK1 w - - 0 8', 'd1e2 a7a6 a1d1');
    expect(rooks.why).toEqual(['It connects your rooks: with nothing between them, they guard each other.']);
    expect(rooks.ahead).toBe('Their most likely reply is to move their pawn to a6, which does not attack anything yet.');
  });

  it('defends a piece before their reply attacks it', () => {
    const fen = 'rnbqkb1r/pppp1ppp/5n2/8/3NP3/8/PPP1QPPP/RNB1KB1R w KQkq - 1 5';
    expect(why(fen, 'c2c3 f8c5 c1e3').why).toEqual(['It defends your knight on d4 before their bishop can attack it.']);
  });

  it('stops the threat they would play if you passed, only when it really no longer works', () => {
    const fen = 'r1b1kbnr/pp1ppppp/2n5/1N6/8/8/PPPP1PPP/R1B1KBNR b KQkq - 0 5';
    const threat = [line('b5c7 e8d8 c7a8', 500)];
    const kd8 = why(fen, 'e8d8 b5a3 e7e5', threat);
    expect(kd8.why).toEqual(['It stops their plan to move their knight to c7, where it would attack your king on e8 and your rook on a8 at once.']);
    expect(kd8.remember).toBe('Before you move, ask what they would do if it were their turn again. Stop that first.');
    expect(why(fen, 'a8b8 b5c7 e8d8', threat).why[0]).not.toContain('stops');
  });

  it('does not call a losing capture a threat', () => {
    const fen = '2bqk2r/2p5/p1n1p2n/1p1pPpp1/3P3p/1BP5/PP1N1PPP/R2QK1NR w KQk - 0 14';
    expect(moveReasons(fen, line('d1c1 c6e5 d4e5', 700), [line('c6e5 d4e5 g5g4', -677)])).toEqual([]);
  });
});

describe('the details of each option', () => {
  const move = lastMove(undefined, EXAMPLE_GAME);
  const options = tutorReport(move, { real: REAL, nullMove: NULL_LINES, candidates: CANDIDATES })
    .answer.lines.filter((l) => l.option)
    .map((l) => optionDetails(l.option));

  it('gives the gap to the best move in plain words, without notation', () => {
    expect(options.map((o) => o.verdict)).toEqual([
      "Best: the engine's top choice in this position.",
      'Good: about 0.5 pawns worse than the best move.',
      'Also fine: about 1 pawn worse than the best move.',
      'Tempting mistake: about 5.5 pawns worse than the best move.',
      'Tempting mistake: about 5 pawns worse than the best move.',
    ]);
  });

  it('says why a good move is good, one reason per sentence', () => {
    expect(options[1].why).toEqual(['It moves your bishop to safety on e5 (your pawn on d4 defends it).', 'It also attacks their rook on h8, so they must deal with that.']);
    expect(options[1].ahead).toBe('They will probably move their rook to g8 to get it out of danger.');
    expect(options[1].remember).toBe(LESSONS.safeSquareThreat);
    expect(options[0].remember).toBe(LESSONS.hanging);
  });

  it('says why a mistake is tempting and what goes wrong', () => {
    expect(options[3].why).toEqual(['It takes their pawn on c7 and also attacks their queen on d8.', 'But your bishop on c7 is not safe there: they can take it back.']);
    expect(options[3].ahead).toBe('If you play this, they will take back with their queen. You give your bishop for a pawn.');
    expect(options[3].remember).toBe(LESSONS.pieceForPawn);
    expect(options[4].why).toEqual(['It looks like a calm, normal move.', 'But it ignores their threat to your bishop on f4.']);
    expect(options[4].ahead).toBe('If you play this, they will take your bishop on f4 with their pawn. In the end you lose 2 points.');
    expect(options[4].remember).toBe(LESSONS.hanging);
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
