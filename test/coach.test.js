import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  attackedPieces,
  coachReport,
  defenders,
  describeThreat,
  findThreats,
  newlyUndefended,
  nullMoveFen,
  whatIfReport,
} from '../src/coach.js';

function lastMove(fen, moves) {
  const chess = new Chess(fen);
  for (const san of moves) chess.move(san);
  return chess.history({ verbose: true }).at(-1);
}

const texts = (report) => report.lines.map((l) => l.text);

describe('attacks and defenders', () => {
  it('lists the pieces a piece attacks, king first then by value', () => {
    const chess = new Chess('4k3/8/4R3/8/3n4/8/2Q5/4K3 b - - 0 1');
    expect(attackedPieces(chess, 'd4').map((p) => p.square)).toEqual(['c2', 'e6']);
  });

  it('does not see through a blocking piece', () => {
    const chess = new Chess('4k3/8/8/8/8/8/1P6/rNR1K3 b - - 0 1');
    expect(attackedPieces(chess, 'a1').map((p) => p.square)).toEqual(['b1']);
    expect(defenders(chess, 'a1')).toEqual([]);
  });

  it('counts pawn and knight defenders', () => {
    const chess = new Chess('4k3/8/2n5/4p3/3P4/8/8/4K3 b - - 0 1');
    expect(defenders(chess, 'e5')).toEqual(['c6']);
  });
});

describe('newlyUndefended', () => {
  it('does not report a defended pawn as hanging', () => {
    const move = lastMove(undefined, ['e4', 'e5', 'Nf3', 'Nc6']);
    expect(newlyUndefended(move)).toEqual([]);
  });

  it('reports a piece the move left undefended', () => {
    const move = lastMove('4k3/8/1p6/2b5/8/8/8/2R1K3 b - - 0 1', ['b5']);
    expect(newlyUndefended(move).map((p) => p.square)).toEqual(['c5']);
  });

  it('ignores a pawn left undefended when the player does not attack it', () => {
    const move = lastMove('4k3/8/1p6/2b5/8/8/8/2R1K3 b - - 0 1', ['b5']);
    expect(newlyUndefended(move).some((p) => p.type === 'p')).toBe(false);
  });
});

describe('nullMoveFen', () => {
  it('gives the move back to the opponent, clears en passant and keeps castling', () => {
    const after = lastMove(undefined, ['e4', 'd5', 'e5', 'f5']).after;
    expect(after).toBe('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3');
    const fen = nullMoveFen(after);
    expect(fen).toBe('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
    expect(new Chess(fen).turn()).toBe('b');
  });

  it('advances the move number when white gets the extra move', () => {
    const fen = nullMoveFen(lastMove(undefined, ['e4']).after);
    expect(fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(() => new Chess(fen)).not.toThrow();
  });

  it('returns null when the player is in check', () => {
    expect(nullMoveFen(lastMove(undefined, ['d4', 'e5', 'Nf3', 'Bb4+']).after)).toBeNull();
  });
});

describe('threats', () => {
  const forkMove = () => lastMove('4k3/8/2n5/8/8/8/8/R3K3 b - - 0 1', ['Nb4']);

  it('needs at least 150 cp of gain for the opponent', () => {
    const real = [{ move: 'e1d2', scoreCp: 40 }];
    expect(findThreats(real, [{ move: 'a', scoreCp: 100 }])).toEqual([]);
    expect(findThreats(real, [{ move: 'a', scoreCp: 110 }])).toHaveLength(1);
    expect(findThreats(real, [{ move: 'a', mate: 3 }])).toHaveLength(1);
    expect(findThreats(real, [{ move: 'a', mate: -3 }])).toEqual([]);
  });

  it('drops other lines that only stop the player winning material', () => {
    const real = [{ move: 'c4b5', scoreCp: 234 }];
    const lines = [{ move: 'b5c4', scoreCp: 536 }, { move: 'a8b8', scoreCp: -76 }, { move: 'c5f2', scoreCp: -78 }];
    expect(findThreats(real, lines).map((l) => l.move)).toEqual(['b5c4']);
  });

  it('does not describe a quiet move as a threat', () => {
    const fen = nullMoveFen(lastMove(undefined, ['e4', 'h5']).after);
    expect(describeThreat(fen, { move: 'g8f6', scoreCp: 300 })).toBeNull();
  });

  it('detects and describes a knight fork threat', () => {
    const move = forkMove();
    const report = coachReport(move, {
      real: [{ move: 'e1d2', scoreCp: 0 }],
      nullMove: [{ move: 'b4c2', scoreCp: 480 }, { move: 'e8d7', scoreCp: 0 }],
    });
    expect(texts(report)).toEqual([
      'They moved their knight from c6 to b4 (Nb4).',
      'It attacks none of your pieces.',
      'If their knight goes to c2, it attacks your king on e1 and your rook on a1. That is a fork.',
      'Stop their knight going to c2: guard that square or move one of those pieces.',
    ]);
    expect(report.arrows).toEqual([{ from: 'b4', to: 'c2', color: 'red' }]);
  });

  it('says there is no direct threat after 1.e4 h5', () => {
    const move = lastMove(undefined, ['e4', 'h5']);
    const report = coachReport(move, {
      real: [{ move: 'd2d4', scoreCp: 90 }, { move: 'g1f3', scoreCp: 80 }],
      nullMove: [{ move: 'g8f6', scoreCp: -60 }, { move: 'd7d5', scoreCp: -70 }],
    });
    expect(texts(report)).toEqual([
      'They moved their pawn from h7 to h5 (h5).',
      'It attacks none of your pieces.',
      'No direct threat.',
      'Develop your knights and bishops. Your knight on g1 is not in play yet.',
    ]);
    expect(report.arrows).toEqual([]);
  });

  it('describes a capture threat with a defend-or-move tip', () => {
    const fen = nullMoveFen(lastMove(undefined, ['e4', 'Nf6']).after);
    const threat = describeThreat(fen, { move: 'f6e4', scoreCp: 200 });
    expect(threat.text).toBe('They threaten to take your pawn on e4 with their knight on f6.');
    expect(threat.tip).toBe('Their knight on f6 attacks your pawn on e4. Defend it or move it.');
    expect(threat.arrow).toEqual({ from: 'f6', to: 'e4', color: 'red' });
  });

  it('tells the player to move a piece attacked by something cheaper', () => {
    const threat = describeThreat('4k3/8/8/2p5/3Q4/8/8/4K3 b - - 0 1', { move: 'c5d4', scoreCp: 900 });
    expect(threat.tip).toBe('Their pawn on c5 attacks your queen on d4. Move it to a safe square.');
  });

  it('describes a mate threat', () => {
    const move = lastMove(undefined, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']);
    const report = coachReport(move, {
      real: [{ move: 'g7g6', scoreCp: -30 }],
      nullMove: [{ move: 'h5f7', mate: 1 }],
    });
    expect(texts(report)).toContain('They threaten checkmate. If their queen takes your pawn on f7, it is checkmate.');
    expect(texts(report).at(-1)).toBe('Guard f7 or block the attack now.');
  });

  it('shows the rules-only parts while the engine is thinking', () => {
    const report = coachReport(forkMove(), 'pending');
    expect(texts(report)).toEqual([
      'They moved their knight from c6 to b4 (Nb4).',
      'It attacks none of your pieces.',
      'Thinking about their move...',
    ]);
  });
});

describe('coachReport', () => {
  const hanging = () => lastMove('4k3/8/1p6/2b5/8/8/8/2R1K3 b - - 0 1', ['b5']);

  it('says you can win a newly undefended piece when the capture is near the best move', () => {
    const report = coachReport(hanging(), {
      real: [{ move: 'c1c5', scoreCp: 320 }, { move: 'e1d2', scoreCp: 0 }],
      nullMove: [{ move: 'c5b4', scoreCp: -300 }],
    });
    expect(texts(report)).toContain('Their bishop on c5 is no longer defended. You can win it.');
    expect(texts(report).at(-1)).toBe('Take their bishop on c5.');
    expect(report.marks).toEqual([{ square: 'c5', color: 'green' }]);
  });

  it('only says undefended when taking is clearly worse than the best move', () => {
    const report = coachReport(hanging(), {
      real: [{ move: 'e1d2', scoreCp: 400 }, { move: 'c1c5', scoreCp: 320 }],
      nullMove: [{ move: 'c5b4', scoreCp: -300 }],
    });
    expect(texts(report)).toContain('Their bishop on c5 is no longer defended.');
    expect(report.marks).toEqual([]);
  });

  it('reports a capture and the pieces the moved piece attacks', () => {
    const move = lastMove(undefined, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Nxc2+']);
    const report = coachReport(move, 'pending');
    expect(texts(report).slice(0, 3)).toEqual([
      'They took your pawn on c2 with their knight (Nxc2+).',
      'You are in check.',
      'Their knight on c2 attacks your king on e1 and your rook on a1.',
    ]);
    expect(report.arrows.map((a) => a.to)).toEqual(['e1', 'a1']);
  });

  it('names the checking piece when the player is in check', () => {
    const move = lastMove(undefined, ['d4', 'e5', 'Nf3', 'Bb4+']);
    const report = coachReport(move, { real: [{ move: 'c2c3', scoreCp: 60 }], nullMove: null });
    expect(texts(report)).toEqual([
      'They moved their bishop from f8 to b4 (Bb4+).',
      'You are in check.',
      'Their bishop on b4 attacks your king on e1.',
      'Their bishop on b4 gives check. You must deal with it first.',
      'Their bishop on b4 is no longer defended.',
      'Get out of check: move your king, block the check, or take the checking piece.',
    ]);
  });

  it('gives the later-game tip when nothing is threatened after move 10', () => {
    const move = lastMove('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30', ['Kd7']);
    const report = coachReport(move, {
      real: [{ move: 'e2e4', scoreCp: 600 }],
      nullMove: [{ move: 'd7c6', scoreCp: -600 }],
    });
    expect(texts(report).at(-1)).toBe('No threat. Look for checks, captures and threats of your own.');
  });
});

describe('whatIfReport', () => {
  const fen = '4k3/8/4R3/1n6/8/8/2Q5/4K3 w - - 0 1';

  it('describes a knight fork from the chosen square', () => {
    const report = whatIfReport(fen, 'b5', 'd4');
    expect(texts(report)).toEqual(['From d4 their knight would attack your queen on c2 and your rook on e6. That is a fork.']);
    expect(report.arrows).toEqual([
      { from: 'd4', to: 'c2', color: 'blue' },
      { from: 'd4', to: 'e6', color: 'blue' },
    ]);
  });

  it('says plainly when the piece would attack nothing', () => {
    expect(texts(whatIfReport(fen, 'b5', 'a8'))).toEqual(['From a8 their knight would attack none of your pieces.']);
  });

  it('does not change the position it was given', () => {
    whatIfReport(fen, 'b5', 'd4');
    expect(new Chess(fen).get('b5')).toEqual({ type: 'n', color: 'b' });
  });
});
