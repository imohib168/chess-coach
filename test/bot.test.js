import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LEVELS, fallbackMove, levelById, lineValue, pickMove } from '../src/bot.js';
import { fromUci } from '../src/game.js';

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const legal = ['e2e4', 'd2d4', 'g1f3', 'c2c4', 'b1c3', 'a2a3', 'h2h4', 'f2f3', 'g2g4', 'd1h5'];
const lines = [
  { move: 'e2e4', scoreCp: 40 },
  { move: 'd2d4', scoreCp: 35 },
  { move: 'g1f3', scoreCp: 30 },
  { move: 'c2c4', scoreCp: 20 },
  { move: 'b1c3', scoreCp: 0 },
  { move: 'a2a3', scoreCp: -20 },
  { move: 'h2h4', scoreCp: -60 },
  { move: 'f2f3', scoreCp: -120 },
];
const blunder = 'd1h5';

function tally(level, runs = 4000, seed = 1) {
  const rng = seeded(seed);
  const counts = {};
  for (let i = 0; i < runs; i++) {
    const move = pickMove(lines, legal, level, rng);
    counts[move] = (counts[move] ?? 0) + 1;
  }
  return counts;
}

describe('pickMove', () => {
  it('always plays the best line at full strength', () => {
    const counts = tally(levelById('full'), 500);
    expect(counts).toEqual({ e2e4: 500 });
  });

  it('prefers the best move more as the level rises', () => {
    const bestShare = LEVELS.map((level) => (tally(level).e2e4 ?? 0) / 4000);
    for (let i = 1; i < bestShare.length; i++) {
      expect(bestShare[i]).toBeGreaterThan(bestShare[i - 1]);
    }
  });

  it('at ~400 often plays sub-optimal moves but is not uniformly random', () => {
    const counts = tally(levelById('400'));
    const best = counts.e2e4 / 4000;
    expect(best).toBeGreaterThan(1 / legal.length + 0.03);
    expect(best).toBeLessThan(0.3);
    expect(counts[blunder]).toBeGreaterThan(0);
  });

  it('at ~1200 almost never plays a move outside the analysed lines', () => {
    const counts = tally(levelById('1200'));
    expect((counts[blunder] ?? 0) / 4000).toBeLessThan(0.01);
  });

  it('falls back to a random legal move when there are no lines', () => {
    expect(legal).toContain(pickMove([], legal, levelById('1200'), seeded(3)));
  });

  it('ignores lines whose move is not legal', () => {
    const move = pickMove([{ move: 'e7e5', scoreCp: 900 }, { move: 'g1f3', scoreCp: 10 }], legal, levelById('full'));
    expect(move).toBe('g1f3');
  });

  it('returns null when there are no legal moves', () => {
    expect(pickMove([], [], levelById('400'))).toBeNull();
  });

  it('ranks a winning mate above any score and a losing mate below', () => {
    expect(lineValue({ mate: 3 })).toBeGreaterThan(lineValue({ mate: 5 }));
    expect(lineValue({ mate: 5 })).toBeGreaterThan(lineValue({ scoreCp: 5000 }));
    expect(lineValue({ mate: -2 })).toBeLessThan(lineValue({ mate: -6 }));
    expect(lineValue({ mate: -6 })).toBeLessThan(lineValue({ scoreCp: -5000 }));
    const move = pickMove([{ move: 'g1f3', scoreCp: 800 }, { move: 'd1h5', mate: 1 }], legal, levelById('full'));
    expect(move).toBe('d1h5');
  });
});

describe('fallbackMove', () => {
  it('plays a mate in one first', () => {
    const chess = new Chess('k7/8/1K6/8/8/8/8/7Q w - - 0 1');
    chess.move(fromUci(fallbackMove(chess.fen())));
    expect(chess.isCheckmate()).toBe(true);
  });

  it('otherwise captures the most valuable piece', () => {
    expect(fallbackMove('4k3/8/8/3q4/2p5/4N3/8/4K3 w - - 0 1')).toBe('e3d5');
  });

  it('otherwise plays a legal move', () => {
    const fen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(['e1d1', 'e1f1', 'e1d2', 'e1e2', 'e1f2']).toContain(fallbackMove(fen, () => 0.5));
  });

  it('returns null when there is no legal move', () => {
    expect(fallbackMove('k7/1Q6/1K6/8/8/8/8/8 b - - 0 1')).toBeNull();
  });
});
