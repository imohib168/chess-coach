import { describe, expect, it } from 'vitest';
import { parseInfo } from '../src/engine.js';

describe('parseInfo', () => {
  it('reads a centipawn MultiPV line', () => {
    const info = parseInfo('info depth 4 seldepth 5 multipv 3 score cp -45 nodes 1146 nps 114600 hashfull 0 time 10 pv a1f1 g7g6 f2f3');
    expect(info).toEqual({ multipv: 3, depth: 4, scoreCp: -45, mate: null, pv: ['a1f1', 'g7g6', 'f2f3'] });
  });

  it('reads a mate score with a bound marker', () => {
    const info = parseInfo('info depth 2 multipv 1 score mate -2 upperbound nodes 10 pv e1e2 d8h4');
    expect(info.mate).toBe(-2);
    expect(info.scoreCp).toBeNull();
    expect(info.pv).toEqual(['e1e2', 'd8h4']);
  });

  it('ignores lines without a pv', () => {
    expect(parseInfo('info depth 0 score mate 0')).toBeNull();
    expect(parseInfo('bestmove e2e4')).toBeNull();
  });
});
