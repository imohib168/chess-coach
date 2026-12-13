import { animateDiff, boardDiff, reducedMotion } from './anim.js';
import { pieceUrl } from './pieces.js';

const FILES = 'abcdefgh';
const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAG_THRESHOLD = 4;
// Half widths and head length in squares.
const ARROW = { shaft: 0.07, head: 0.2, length: 0.34 };
const BEST_ARROW = { shaft: 0.105, head: 0.27, length: 0.42 };

export function pieceImage(piece) {
  return Object.assign(document.createElement('img'), { className: 'piece', src: pieceUrl(piece), alt: '', draggable: false });
}

function svg(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

export function createBoard(root, { getMoves, onMove, onSquareClick }) {
  root.classList.add('board-wrap');
  const grid = document.createElement('div');
  grid.className = 'board';
  const overlay = document.createElementNS(SVG_NS, 'svg');
  overlay.setAttribute('class', 'board-overlay');
  overlay.setAttribute('viewBox', '0 0 8 8');
  const promo = document.createElement('div');
  promo.className = 'promo hidden';
  root.append(grid, overlay, promo);

  let state = { board: [], orientation: 'w', lastMove: null, check: null };
  let selected = null;
  let targets = [];
  let drag = null;
  let arrows = [];
  let marks = [];
  let cancelPromotion = null;
  let focused = null;
  // A piece dropped by dragging is already where the player let go, so it lands without a slide.
  let dropped = false;

  function squareName(row, col) {
    return state.orientation === 'w' ? FILES[col] + (8 - row) : FILES[7 - col] + (row + 1);
  }

  function pieceAt(square) {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]);
    return state.board[8 - rank]?.[file] ?? null;
  }

  function squareFromPoint(x, y) {
    const rect = grid.getBoundingClientRect();
    const col = Math.floor(((x - rect.left) / rect.width) * 8);
    const row = Math.floor(((y - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return squareName(row, col);
  }

  function center(square) {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]);
    return state.orientation === 'w' ? [file + 0.5, 8.5 - rank] : [7.5 - file, rank - 0.5];
  }

  function drawOverlay() {
    overlay.replaceChildren();
    for (const { square, color } of marks) {
      const [cx, cy] = center(square);
      overlay.append(svg('circle', { class: `mark ${color}`, cx, cy, r: 0.44 }));
    }
    // The best arrow is drawn last so arrows sharing its piece do not cover it.
    const ordered = [...arrows.filter((a) => a.color !== 'best'), ...arrows.filter((a) => a.color === 'best')];
    for (const { from, to, color } of ordered) {
      const [x1, y1] = center(from);
      const [x2, y2] = center(to);
      const { shaft, head, length } = color === 'best' ? BEST_ARROW : ARROW;
      const tip = Math.hypot(x2 - x1, y2 - y1) - 0.2;
      const neck = tip - length;
      const points = [[0.2, -shaft], [neck, -shaft], [neck, -head], [tip, 0], [neck, head], [neck, shaft], [0.2, shaft]];
      const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      const dim = focused && !(focused.from === from && focused.to === to);
      overlay.append(
        svg('polygon', {
          class: `arrow ${color}${dim ? ' dim' : ''}`,
          points: points.map((p) => p.join(',')).join(' '),
          transform: `translate(${x1} ${y1}) rotate(${angle})`,
        }),
      );
    }
    // Badges go on top of every arrow, in the corner of the target square, so a crossing arrow cannot hide one.
    for (const { from, to, color, badge } of arrows) {
      if (!badge) continue;
      const [x, y] = center(to);
      const cx = Math.min(x + 0.3, 7.78);
      const cy = Math.max(y - 0.3, 0.22);
      const dim = focused && !(focused.from === from && focused.to === to);
      const group = svg('g', { class: `arrow-badge ${color}${dim ? ' dim' : ''}` });
      group.append(svg('circle', { cx, cy, r: 0.2 }));
      const label = svg('text', { x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      label.textContent = badge;
      group.append(label);
      overlay.append(group);
    }
  }

  function render() {
    grid.replaceChildren();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const name = squareName(row, col);
        const sq = document.createElement('div');
        sq.className = `sq ${(row + col) % 2 === 0 ? 'light' : 'dark'}`;
        sq.dataset.square = name;
        if (state.lastMove && (name === state.lastMove.from || name === state.lastMove.to)) sq.classList.add('last');
        if (name === selected) sq.classList.add('selected');
        if (name === state.check) sq.classList.add('check');

        if (col === 0) sq.append(Object.assign(document.createElement('span'), { className: 'coord rank', textContent: name[1] }));
        if (row === 7) sq.append(Object.assign(document.createElement('span'), { className: 'coord file', textContent: name[0] }));

        const piece = pieceAt(name);
        if (piece) {
          const el = pieceImage(piece);
          if (drag?.ghost && drag.from === name) el.classList.add('lifted');
          sq.append(el);
        }
        if (targets.some((m) => m.to === name)) {
          const marker = document.createElement('span');
          marker.className = piece || targets.some((m) => m.to === name && m.flags.includes('e')) ? 'marker ring' : 'marker dot';
          sq.append(marker);
        }
        grid.append(sq);
      }
    }
  }

  function clearSelection() {
    selected = null;
    targets = [];
  }

  function choosePromotion(color) {
    return new Promise((resolve) => {
      const done = (type) => {
        promo.classList.add('hidden');
        cancelPromotion = null;
        resolve(type);
      };
      cancelPromotion = () => done(null);
      promo.replaceChildren();
      const box = document.createElement('div');
      box.className = 'promo-box';
      for (const type of ['q', 'r', 'b', 'n']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.append(pieceImage({ type, color }));
        button.addEventListener('click', (e) => {
          e.stopPropagation();
          done(type);
        });
        box.append(button);
      }
      promo.append(box);
      promo.onclick = () => done(null);
      promo.classList.remove('hidden');
    });
  }

  async function attemptMove(from, to, dragged = false) {
    const candidates = targets.filter((m) => m.to === to);
    clearSelection();
    if (candidates.length === 0) {
      render();
      return;
    }
    let promotion;
    if (candidates[0].promotion) {
      render();
      promotion = await choosePromotion(candidates[0].color);
      if (!promotion) return;
    }
    dropped = dragged;
    onMove({ from, to, promotion });
  }

  grid.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const square = squareFromPoint(e.clientX, e.clientY);
    if (!square) return;
    if (onSquareClick?.(square)) return;
    if (selected && targets.some((m) => m.to === square)) {
      attemptMove(selected, square);
      return;
    }
    const moves = getMoves(square);
    if (moves.length === 0) {
      clearSelection();
      render();
      return;
    }
    const wasSelected = square === selected;
    selected = square;
    targets = moves;
    drag = { from: square, x: e.clientX, y: e.clientY, ghost: null, wasSelected };
    grid.setPointerCapture(e.pointerId);
    render();
  });

  grid.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_THRESHOLD) return;
      drag.ghost = pieceImage(pieceAt(drag.from));
      drag.ghost.classList.add('ghost');
      drag.ghost.style.width = drag.ghost.style.height = `${grid.getBoundingClientRect().width / 8}px`;
      document.body.append(drag.ghost);
      render();
    }
    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
  });

  function endDrag(e, drop) {
    if (!drag) return;
    const { from, ghost, wasSelected } = drag;
    drag = null;
    if (!ghost) {
      if (wasSelected) {
        clearSelection();
        render();
      }
      return;
    }
    ghost.remove();
    const square = drop ? squareFromPoint(e.clientX, e.clientY) : null;
    if (square && square !== from && targets.some((m) => m.to === square)) {
      attemptMove(from, square, true);
    } else {
      render();
    }
  }

  grid.addEventListener('pointerup', (e) => endDrag(e, true));
  grid.addEventListener('pointercancel', (e) => endDrag(e, false));

  return {
    overlay,
    update(next) {
      // Redraws for unrelated reasons (a verdict arriving, the engine loading) must not drop the
      // selected piece or close the promotion picker; only a different position does.
      const changed = next.board && JSON.stringify(next.board) !== JSON.stringify(state.board);
      if (changed) cancelPromotion?.();
      const animate = changed && state.board.length && (next.orientation ?? state.orientation) === state.orientation && !reducedMotion();
      const diff = animate ? boardDiff(state.board, next.board) : null;
      if (diff && dropped) diff.moves = [];
      dropped = false;
      state = { ...state, ...next };
      if (changed) clearSelection();
      render();
      if (diff) animateDiff(grid, diff, { center, pieceImage });
      drawOverlay();
    },
    setArrows(nextArrows, nextMarks = []) {
      arrows = nextArrows;
      marks = nextMarks;
      focused = null;
      drawOverlay();
    },
    // Dims every arrow but the one from-to; null shows them all again.
    focusArrow(arrow) {
      focused = arrow;
      drawOverlay();
    },
  };
}
