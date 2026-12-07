import { Chess, validateFen } from 'chess.js';
import { lineValue } from './bot.js';
import { fromUci } from './game.js';

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const THREAT_GAIN = 150;
export const WIN_MARGIN = 50;
export const OTHER_THREAT_MARGIN = 100;
const OPENING_MOVES = 10;
export const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const other = (color) => (color === 'w' ? 'b' : 'w');
// The king sorts first so a check is always named before other targets.
const order = (piece) => (piece.type === 'k' ? 100 : PIECE_VALUES[piece.type]);
export const yours = (p) => `your ${NAMES[p.type]} on ${p.square}`;
export const theirs = (p) => `their ${NAMES[p.type]} on ${p.square}`;
export const capitalise = (text) => text[0].toUpperCase() + text.slice(1);

export function list(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export function pieces(chess, color) {
  return chess.board().flat().filter((p) => p && p.color === color);
}

export function capturedSquare(move) {
  return move.flags.includes('e') ? move.to[0] + move.from[1] : move.to;
}

function rookMove(move) {
  const kingside = move.flags.includes('k');
  if (!kingside && !move.flags.includes('q')) return null;
  const rank = move.from[1];
  return kingside ? { from: `h${rank}`, to: `f${rank}` } : { from: `a${rank}`, to: `d${rank}` };
}

export function attackedPieces(chess, square) {
  const piece = chess.get(square);
  if (!piece) return [];
  return pieces(chess, other(piece.color))
    .filter((p) => chess.attackers(p.square, piece.color).includes(square))
    .sort((a, b) => order(b) - order(a));
}

export function defenders(chess, square) {
  const piece = chess.get(square);
  return piece ? chess.attackers(square, piece.color) : [];
}

export function isFork(piece, targets) {
  const bigger = targets.filter((t) => t.type !== 'k' && PIECE_VALUES[t.type] > PIECE_VALUES[piece.type]);
  const king = targets.some((t) => t.type === 'k');
  return bigger.length >= 2 || (king && targets.some((t) => t.type !== 'k' && t.type !== 'p'));
}

// Pawns only count when the player attacks them, otherwise every pawn push would be reported.
export function newlyUndefended(move) {
  const before = new Chess(move.before);
  const after = new Chess(move.after);
  const you = other(move.color);
  const rook = rookMove(move);
  const squareBefore = (square) => {
    if (square === move.to) return move.from;
    if (rook && square === rook.to) return rook.from;
    return square;
  };
  return pieces(after, move.color).filter((p) => {
    if (p.type === 'k') return false;
    if (p.type === 'p' && !after.isAttacked(p.square, you)) return false;
    return before.attackers(squareBefore(p.square), move.color).length > 0 && defenders(after, p.square).length === 0;
  });
}

export function winningCapture(square, realLines) {
  if (!realLines?.length) return null;
  const best = lineValue(realLines[0]);
  return realLines.find((l) => l.move.slice(2, 4) === square && lineValue(l) >= best - WIN_MARGIN) ?? null;
}

export function nullMoveFen(fen) {
  if (new Chess(fen).inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = other(parts[1]);
  parts[3] = '-';
  if (parts[1] === 'w') parts[5] = String(Number(parts[5]) + 1);
  const next = parts.join(' ');
  return validateFen(next).ok ? next : null;
}

// realLines are scored for the player (to move), nullLines for the opponent moving twice,
// so the opponent's gain from the extra move is nullScore + realScore.
// When the player has a strong move of their own, any null-move line that merely stops it also
// clears the gain bar, so lines other than the best must also be close to the best null-move line.
export function findThreats(realLines, nullLines) {
  if (!realLines?.length || !nullLines?.length) return null;
  const real = realLines[0];
  const best = lineValue(nullLines[0]);
  return nullLines.filter(
    (l) =>
      l.mate > 0 ||
      (l.mate == null &&
        real.mate == null &&
        l.scoreCp + real.scoreCp >= THREAT_GAIN &&
        lineValue(l) >= best - OTHER_THREAT_MARGIN),
  );
}

export function describeThreat(nullFen, line) {
  const chess = new Chess(nullFen);
  let move;
  try {
    move = chess.move(fromUci(line.move));
  } catch {
    return null;
  }
  const name = NAMES[move.piece];
  const piece = { type: move.promotion ?? move.piece, color: move.color };
  const targets = attackedPieces(chess, move.to);
  const fork = isFork(piece, targets);
  const check = chess.inCheck();
  const captured = move.captured ? { type: move.captured, square: capturedSquare(move) } : null;
  const arrow = { from: move.from, to: move.to, color: 'red' };
  const going = captured ? `their ${name} takes ${yours(captured)}` : `their ${name} goes to ${move.to}`;

  if (line.mate === 1) {
    return { text: `They threaten checkmate. If ${going}, it is checkmate.`, tip: `Guard ${move.to} or block the attack now.`, arrow };
  }
  if (line.mate > 1) {
    return {
      text: `They threaten checkmate. If ${going}, they can force checkmate in ${line.mate} moves.`,
      tip: 'Stop the checkmate threat before anything else.',
      arrow,
    };
  }
  if (captured) {
    let text = `They threaten to take ${yours(captured)} with their ${name} on ${move.from}.`;
    if (check) text += ' That would be check.';
    if (fork) text += ` From ${move.to} it would also attack ${list(targets.map(yours))}. That is a fork.`;
    const advice = PIECE_VALUES[move.piece] < PIECE_VALUES[captured.type] ? 'Move it to a safe square.' : 'Defend it or move it.';
    return { text, tip: `Their ${name} on ${move.from} attacks ${yours(captured)}. ${advice}`, arrow };
  }
  if (fork) {
    return {
      text: `If their ${name} goes to ${move.to}, it attacks ${list(targets.map(yours))}. That is a fork.`,
      tip: `Stop their ${name} going to ${move.to}: guard that square or move one of those pieces.`,
      arrow,
    };
  }
  const bigger = targets.filter((t) => t.type !== 'k' && PIECE_VALUES[t.type] > PIECE_VALUES[piece.type]);
  const tip = `Find a move that stops their ${name} going to ${move.to}.`;
  if (check) return { text: `If their ${name} goes to ${move.to}, it is check. That would give them a big advantage.`, tip, arrow };
  if (bigger.length) return { text: `If their ${name} goes to ${move.to}, it attacks ${list(bigger.map(yours))}.`, tip, arrow };
  // A quiet engine move that gains this much is often their defence against the player's own threat, not a threat.
  return null;
}

function describeMove(move) {
  if (move.flags.includes('k')) return `They castled kingside (${move.san}).`;
  if (move.flags.includes('q')) return `They castled queenside (${move.san}).`;
  const name = NAMES[move.piece];
  const promotion = move.promotion ? ` and promoted it to a ${NAMES[move.promotion]}` : '';
  if (move.captured) {
    const victim = { type: move.captured, square: capturedSquare(move) };
    return `They took ${yours(victim)} with their ${name}${promotion} (${move.san}).`;
  }
  return `They moved their ${name} from ${move.from} to ${move.to}${promotion} (${move.san}).`;
}

function openingTip(chess, you) {
  if (Number(chess.fen().split(' ')[5]) > OPENING_MOVES) return null;
  const home = you === 'w' ? '1' : '8';
  const mine = (square, type) => {
    const p = chess.get(square);
    return p?.color === you && p.type === type;
  };
  const idle = [['g', 'n'], ['b', 'n'], ['f', 'b'], ['c', 'b']]
    .filter(([file, type]) => mine(file + home, type))
    .map(([file, type]) => ({ type, square: file + home }));
  const queenOut = pieces(chess, you).some((p) => p.type === 'q' && p.square !== `d${home}`);
  if (idle.length && queenOut) return 'Do not bring your queen out early. Develop your knights and bishops first.';
  if (!['d4', 'e4', 'd5', 'e5'].some((sq) => mine(sq, 'p'))) return 'Control the centre: move your e-pawn or d-pawn forward.';
  if (idle.length) return `Develop your knights and bishops. ${capitalise(yours(idle[0]))} is not in play yet.`;
  const rights = chess.getCastlingRights(you);
  if (mine(`e${home}`, 'k') && (rights.k || rights.q)) return 'Castle soon to keep your king safe.';
  return null;
}

// analysis is 'pending', 'unavailable', 'over' (the game has ended), or { real, nullMove } with engine lines for the position after the move.
export function coachReport(move, analysis) {
  const after = new Chess(move.after);
  const you = other(move.color);
  const lines = [{ text: describeMove(move), kind: 'move' }];
  const arrows = [];
  const marks = [];

  if (after.isCheckmate()) lines.push({ text: 'Checkmate. They win.', kind: 'threat' });
  else if (after.inCheck()) lines.push({ text: 'You are in check.', kind: 'threat' });

  const mover = rookMove(move)?.to ?? move.to;
  const targets = attackedPieces(after, mover);
  lines.push({
    text: targets.length
      ? `${capitalise(theirs({ type: after.get(mover).type, square: mover }))} attacks ${list(targets.map(yours))}.`
      : 'It attacks none of your pieces.',
    kind: 'attack',
  });
  for (const t of targets) arrows.push({ from: mover, to: t.square, color: 'blue' });
  if (analysis === 'over' || after.isGameOver()) return { lines, arrows, marks };

  const real = typeof analysis === 'object' ? analysis.real : null;
  const undefended = [];
  let win = null;
  for (const p of newlyUndefended(move)) {
    const capture = winningCapture(p.square, real);
    undefended.push({ text: `${capitalise(theirs(p))} is no longer defended.${capture ? ' You can win it.' : ''}`, kind: capture ? 'win' : 'info' });
    if (capture) {
      marks.push({ square: p.square, color: 'green' });
      win ??= p;
    }
  }

  let tip = null;
  if (after.inCheck()) {
    const king = after.findPiece({ type: 'k', color: you })[0];
    const checkers = after.attackers(king, move.color).map((square) => ({ ...after.get(square), square }));
    if (checkers.length > 1) {
      lines.push({ text: `${capitalise(list(checkers.map(theirs)))} both give check. You must move your king.`, kind: 'threat' });
      tip = 'Move your king to a safe square.';
    } else {
      lines.push({ text: `${capitalise(theirs(checkers[0]))} gives check. You must deal with it first.`, kind: 'threat' });
      tip = 'Get out of check: move your king, block the check, or take the checking piece.';
    }
    if (analysis === 'pending') lines.push({ text: 'Thinking about their move...', kind: 'note' });
  } else if (analysis === 'pending') {
    lines.push({ text: 'Thinking about their move...', kind: 'note' });
  } else {
    const nullFen = nullMoveFen(move.after);
    const threats = nullFen && real ? findThreats(real, analysis.nullMove) : null;
    if (!threats) {
      lines.push({ text: 'The engine is not available, so threats were not checked.', kind: 'note' });
    } else {
      const described = [];
      for (const line of threats) {
        const threat = describeThreat(nullFen, line);
        if (threat && !described.some((d) => d.text === threat.text)) described.push(threat);
      }
      for (const threat of described.slice(0, 2)) {
        lines.push({ text: threat.text, kind: 'threat' });
        const same = arrows.findIndex((a) => a.from === threat.arrow.from && a.to === threat.arrow.to);
        if (same !== -1) arrows.splice(same, 1);
        arrows.push(threat.arrow);
      }
      if (described.length) tip = described[0].tip;
      else {
        lines.push({ text: 'No direct threat.', kind: 'safe' });
        tip = win ? `Take ${theirs(win)}.` : (openingTip(after, you) ?? 'No threat. Look for checks, captures and threats of your own.');
      }
    }
  }

  lines.push(...undefended);
  if (tip) lines.push({ text: tip, kind: 'tip' });
  return { lines, arrows, marks };
}

export function whatIfReport(fen, from, to = null) {
  if (!from) return { lines: [{ text: 'Click one of their pieces, then any square.', kind: 'note' }], arrows: [], marks: [] };
  const chess = new Chess(fen);
  const piece = chess.get(from);
  const name = NAMES[piece.type];
  const marks = [{ square: from, color: 'blue' }];
  if (!to) {
    return { lines: [{ text: `Now click any square to see what their ${name} on ${from} would attack from there.`, kind: 'note' }], arrows: [], marks };
  }
  if (to !== from && chess.get(to)?.type === 'k') {
    return { lines: [{ text: 'Pick a square without a king on it.', kind: 'note' }], arrows: [], marks };
  }
  if (to !== from) {
    chess.remove(from);
    chess.put(piece, to);
  }
  const targets = attackedPieces(chess, to);
  const text = targets.length
    ? `From ${to} their ${name} would attack ${list(targets.map(yours))}.${isFork(piece, targets) ? ' That is a fork.' : ''}`
    : `From ${to} their ${name} would attack none of your pieces.`;
  return { lines: [{ text, kind: 'attack' }], arrows: targets.map((t) => ({ from: to, to: t.square, color: 'blue' })), marks };
}
