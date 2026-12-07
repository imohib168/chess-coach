const FILES = 'abcdefgh';
const SLIDE_MS = 180;
const FADE_MS = 180;
// A bigger change (a jump to the start, a new game) is shown at once instead of as a crowd of slides.
const MAX_MOVED = 4;
const MAX_CAPTURED = 2;

const same = (a, b) => (a?.type ?? null) === (b?.type ?? null) && (a?.color ?? null) === (b?.color ?? null);

// before and after are chess.js board() arrays. Each piece that arrived is matched to the nearest
// piece of the same kind that left; a pawn that became another piece (or back) matches as a fallback.
// Pieces that left without a match were captured. Returns null when the change is too big to animate.
export function boardDiff(before, after) {
  const left = [];
  const arrived = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const a = before[row]?.[col] ?? null;
      const b = after[row]?.[col] ?? null;
      if (same(a, b)) continue;
      const square = FILES[col] + (8 - row);
      if (a) left.push({ square, piece: a, row, col });
      if (b) arrived.push({ square, piece: b, row, col });
    }
  }
  const moves = [];
  const nearest = (to, fits) => {
    let pick = null;
    for (const from of left) {
      if (from.used || !fits(from.piece)) continue;
      const distance = Math.hypot(from.row - to.row, from.col - to.col);
      if (!pick || distance < pick.distance) pick = { from, distance };
    }
    return pick?.from ?? null;
  };
  // Exact matches first, so a promotion fallback never takes a piece that has its own match.
  for (const fits of [(p, to) => same(p, to.piece), (p, to) => p.color === to.piece.color && (p.type === 'p' || to.piece.type === 'p')]) {
    for (const to of arrived) {
      if (to.matched) continue;
      const from = nearest(to, (p) => fits(p, to));
      if (!from) continue;
      from.used = to.matched = true;
      moves.push({ from: from.square, to: to.square, piece: to.piece });
    }
  }
  const captured = left.filter((l) => !l.used).map(({ square, piece }) => ({ square, piece }));
  if (moves.length > MAX_MOVED || captured.length > MAX_CAPTURED) return null;
  return { moves, captured, appeared: arrived.filter((a) => !a.matched).map(({ square, piece }) => ({ square, piece })) };
}

export function reducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

// Runs on the freshly rendered grid, so the final position is already exact; the slides only
// offset pieces for a moment, and the next render replaces them along with any unfinished animation.
export function animateDiff(grid, diff, { center, pieceImage }) {
  const squareEl = (square) => grid.querySelector(`[data-square="${square}"]`);
  for (const { square, piece } of diff.captured) {
    const ghost = pieceImage(piece);
    ghost.classList.add('fading');
    squareEl(square)?.prepend(ghost);
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' }).onfinish = () => ghost.remove();
  }
  for (const { from, to } of diff.moves) {
    const el = squareEl(to)?.querySelector('.piece:not(.fading)');
    if (!el) continue;
    const [fx, fy] = center(from);
    const [tx, ty] = center(to);
    el.classList.add('sliding');
    el.animate([{ transform: `translate(${(fx - tx) * 100}%, ${(fy - ty) * 100}%)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: 'ease-out' }).onfinish = () =>
      el.classList.remove('sliding');
  }
}
