const SVG_NS = 'http://www.w3.org/2000/svg';
export const GRAPH = { width: 320, height: 96, pad: 6 };
// Scores beyond 10 pawns, and every mate, sit at the edge so one big number does not flatten the rest.
export const GRAPH_CLAMP = 1000;

// scores are the player's scores in centipawns after each ply, index 0 being the start; null where not known.
export function graphPoints(scores, { width, height, pad } = GRAPH) {
  const last = Math.max(1, scores.length - 1);
  const mid = height / 2;
  return scores.map((score, ply) => {
    if (score == null) return null;
    const value = Math.max(-GRAPH_CLAMP, Math.min(GRAPH_CLAMP, score));
    return { ply, x: pad + (ply / last) * (width - 2 * pad), y: mid - (value / GRAPH_CLAMP) * (mid - pad) };
  });
}

// An unknown score breaks the line instead of joining its neighbours.
export function graphPath(points) {
  let d = '';
  let joined = false;
  for (const p of points) {
    if (!p) {
      joined = false;
      continue;
    }
    d += `${joined ? 'L' : 'M'}${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10}`;
    joined = true;
  }
  return d;
}

// x is in viewBox units; plies is the number of moves in the game.
export function plyAt(x, plies, { width, pad } = GRAPH) {
  const share = (x - pad) / (width - 2 * pad);
  return Math.max(0, Math.min(plies, Math.round(share * plies)));
}

function node(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

// dots are { ply, tone } for the moves to mark; current is the ply shown on the board.
export function drawGraph(svg, scores, dots, current) {
  const { width, height, pad } = GRAPH;
  const points = graphPoints(scores);
  const x = (ply) => pad + (ply / Math.max(1, scores.length - 1)) * (width - 2 * pad);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const children = [
    node('rect', { class: 'graph-better', x: 0, y: 0, width, height: height / 2 }),
    node('line', { class: 'graph-mid', x1: pad, y1: height / 2, x2: width - pad, y2: height / 2 }),
    node('path', { class: 'graph-line', d: graphPath(points) }),
    node('line', { class: 'graph-current', x1: x(current), y1: 0, x2: x(current), y2: height }),
  ];
  for (const { ply, tone } of dots) children.push(node('circle', { class: `graph-dot ${tone}`, cx: x(ply), cy: points[ply]?.y ?? height / 2, r: 3.5 }));
  svg.replaceChildren(...children);
}
