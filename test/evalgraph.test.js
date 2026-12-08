import { describe, expect, it } from 'vitest';
import { GRAPH_CLAMP, graphPath, graphPoints, plyAt } from '../src/evalgraph.js';
import { MATE_VALUE } from '../src/bot.js';

const SIZE = { width: 100, height: 50, pad: 5 };

describe('graphPoints', () => {
  it('spreads the plies over the width and puts an even score on the middle line', () => {
    expect(graphPoints([0, 0, 0], SIZE)).toEqual([
      { ply: 0, x: 5, y: 25 },
      { ply: 1, x: 50, y: 25 },
      { ply: 2, x: 95, y: 25 },
    ]);
  });

  it('puts a better score higher and clamps big scores and mates to the edge', () => {
    const [up, down, big, mate, mated] = graphPoints([GRAPH_CLAMP / 2, -GRAPH_CLAMP / 2, 5000, MATE_VALUE - 3, -MATE_VALUE], SIZE);
    expect(up.y).toBe(15);
    expect(down.y).toBe(35);
    expect(big.y).toBe(5);
    expect(mate.y).toBe(5);
    expect(mated.y).toBe(45);
  });

  it('keeps unknown scores as gaps', () => {
    expect(graphPoints([0, null, 0], SIZE)[1]).toBeNull();
  });
});

describe('graphPath', () => {
  it('joins known points and starts again after a gap', () => {
    expect(graphPath(graphPoints([0, 500, null, 0], SIZE))).toBe('M5 25L35 15M95 25');
    expect(graphPath([])).toBe('');
  });
});

describe('plyAt', () => {
  it('maps a point on the graph to the nearest ply inside the game', () => {
    expect(plyAt(5, 10, SIZE)).toBe(0);
    expect(plyAt(50, 10, SIZE)).toBe(5);
    expect(plyAt(54, 10, SIZE)).toBe(5);
    expect(plyAt(0, 10, SIZE)).toBe(0);
    expect(plyAt(100, 10, SIZE)).toBe(10);
  });
});
