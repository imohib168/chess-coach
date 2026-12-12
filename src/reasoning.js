import { Chess } from 'chess.js';
import { lineValue } from './bot.js';
import {
  NAMES,
  PIECE_VALUES,
  attackedPieces,
  capitalise,
  capturedSquare,
  coachReport,
  describeThreat,
  findThreats,
  isFork,
  list,
  nullMoveFen,
  other,
  pieces,
  theirs,
  yours,
} from './coach.js';
import { ESCAPE_TEXT, LOSING_CP, SAVING_TEXT, drawKind, drawnText, escapeKind, stalemates, wasLosing } from './draws.js';
import { fromUci, lineMoves } from './game.js';
import { materialBalance } from './material.js';

export const GOOD_MARGIN = 80;
export const MISTAKE_LOSS = 150;
export const NUMBER_TOLERANCE = 1;
export const MAX_CANDIDATES = 5;
const MAX_GOOD = 3;
const MAX_MISTAKES = 2;
const MAX_PLAYOUT = 8;
const MIN_PLAYOUT = 4;
const OPENING_MOVES = 10;
const GOOD_LABELS = ['Best', 'Good', 'Also fine'];
// Upper bounds of centipawn loss for each label; anything above the last bound is a blunder.
export const VERDICTS = [
  { label: 'Best', max: 20 },
  { label: 'Good', max: 60 },
  { label: 'Inaccuracy', max: MISTAKE_LOSS - 1 },
  { label: 'Mistake', max: 299 },
];
const SEE_VALUES = { ...PIECE_VALUES, k: 100 };
const CENTRE = ['d4', 'e4', 'd5', 'e5'];

export const LESSONS = {
  check: 'When you are in check, look at all three answers: move the king, block, or take the checking piece.',
  mate: 'A checkmate threat comes before everything else: stop it first.',
  fork: 'When one piece attacks two, look for a move that saves both, often with a check or a threat of your own.',
  safeSquareThreat: 'When a piece is attacked, first look for a safe square that also creates a threat.',
  cheaperAttacker: 'A piece attacked by a cheaper piece is not safe just because it is defended.',
  hanging: 'Before every move, check which of your pieces are attacked and whether they are defended.',
  pieceForPawn: 'Do not trade a piece for a pawn: a knight or bishop is worth 3 pawns.',
  defended: 'Count attackers and defenders: a piece with enough defenders and no cheaper attacker is safe.',
  develop: 'Develop your knights and bishops before you start an attack.',
  castle: 'Castle early to keep your king safe.',
  tradeAhead: 'When you are ahead in material, trade pieces to make the win easier.',
  checksCapturesThreats: 'Before every move, look for checks, captures and threats, for both sides.',
  saveDraw: 'When you are losing, look for perpetual check or stalemate to save a draw.',
  escape: 'When you are winning, leave their king a legal move and do not allow endless checks or repeated positions.',
  undefended: 'After each of their moves, look for what they left undefended: checks and captures first.',
};

const points = (n) => `${n} point${n === 1 ? '' : 's'}`;
const withSquare = (chess, square) => ({ ...chess.get(square), square });

function cheapest(board, square, color) {
  return board
    .attackers(square, color)
    .map((sq) => withSquare(board, sq))
    .sort((a, b) => SEE_VALUES[a.type] - SEE_VALUES[b.type])[0];
}

// Static exchange evaluation: what `by` wins by starting a capture sequence on square, each side
// taking back with its cheapest piece and stopping when that would lose. Pins are ignored; x-rays
// are found because the captures are replayed on a copy of the board.
export function see(chess, square, by) {
  const board = new Chess(chess.fen());
  const target = board.get(square);
  if (!target || target.color === by) return 0;
  const gains = [];
  let value = SEE_VALUES[target.type];
  let side = by;
  for (;;) {
    const attacker = cheapest(board, square, side);
    if (!attacker) break;
    if (attacker.type === 'k' && cheapest(board, square, other(side))) break;
    gains.push(value);
    board.remove(attacker.square);
    board.remove(square);
    board.put({ type: attacker.type, color: side }, square);
    value = SEE_VALUES[attacker.type];
    side = other(side);
  }
  if (!gains.length) return 0;
  let rest = 0;
  for (let i = gains.length - 1; i > 0; i--) rest = Math.max(0, gains[i] - rest);
  return gains[0] - rest;
}

export function exchange(chess, square) {
  const piece = withSquare(chess, square);
  const byValue = (a, b) => SEE_VALUES[a.type] - SEE_VALUES[b.type];
  return {
    piece,
    attackers: chess.attackers(square, other(piece.color)).map((sq) => withSquare(chess, sq)).sort(byValue),
    defenders: chess.attackers(square, piece.color).map((sq) => withSquare(chess, sq)).sort(byValue),
    gain: see(chess, square, other(piece.color)),
  };
}

// Pieces of color that the other side would win material by taking, most valuable loss first.
export function hanging(chess, color) {
  return pieces(chess, color)
    .filter((p) => p.type !== 'k')
    .map((p) => exchange(chess, p.square))
    .filter((e) => e.gain > 0)
    .sort((a, b) => b.gain - a.gain);
}

// Plays at least two moves each of the PV and then until the captures stop, so a claim like
// "you lose 2 points" counts a recapture the engine delays by a move.
export function playOut(fen, pv = []) {
  const chess = new Chess(fen);
  const you = chess.turn();
  const moves = [];
  let material = 0;
  for (const uci of pv.slice(0, MAX_PLAYOUT)) {
    let move;
    try {
      move = chess.move(fromUci(uci));
    } catch {
      break;
    }
    moves.push(move);
    const sign = move.color === you ? 1 : -1;
    if (move.captured) material += sign * PIECE_VALUES[move.captured];
    if (move.promotion) material += sign * (PIECE_VALUES[move.promotion] - 1);
    const next = pv[moves.length];
    const nextTarget = next && chess.get(next.slice(2, 4));
    if (moves.length >= MIN_PLAYOUT && !(nextTarget && nextTarget.color !== chess.turn())) break;
  }
  return { moves, material };
}

function tryMove(fen, uci) {
  const chess = new Chess(fen);
  try {
    return { chess, move: chess.move(fromUci(uci)) };
  } catch {
    return null;
  }
}

// A move ignores the threat when the most valuable hanging piece can still be won after it, and the
// moved piece goes where nothing attacks it, so the example shows the cost of the threat alone.
function ignores(fen, uci, threat) {
  const played = tryMove(fen, uci);
  if (!played || played.move.from === threat.piece.square) return false;
  if (played.chess.attackers(played.move.to, other(threat.piece.color)).length) return false;
  const left = hanging(played.chess, threat.piece.color);
  return left.length === 1 && left[0].piece.square === threat.piece.square;
}

// Whether the side to move in fen can give checkmate at once.
function matesNext(fen) {
  return fen ? new Chess(fen).moves().some((san) => san.endsWith('#')) : false;
}

export function goodLines(realLines) {
  if (!realLines?.length) return [];
  const best = lineValue(realLines[0]);
  return realLines.filter((l) => lineValue(l) >= best - GOOD_MARGIN).slice(0, MAX_GOOD);
}

// Your pieces that cannot move without exposing a more valuable piece (or the king) behind them to a slider.
function pins(chess, color) {
  const them = other(color);
  const worth = (p) => (p.type === 'k' ? 100 : PIECE_VALUES[p.type]);
  const out = [];
  for (const piece of pieces(chess, color)) {
    if (piece.type === 'k') continue;
    const sliders = chess.attackers(piece.square, them).filter((sq) => 'brq'.includes(chess.get(sq).type));
    if (!sliders.length) continue;
    const without = new Chess(chess.fen());
    without.remove(piece.square);
    for (const sq of sliders) {
      const by = withSquare(chess, sq);
      const behind = pieces(without, color).find(
        (p) => worth(p) > worth(piece) && worth(p) > worth(by) && without.attackers(p.square, them).includes(sq) && !chess.attackers(p.square, them).includes(sq),
      );
      if (behind) out.push({ piece, by, behind });
    }
  }
  return out;
}

// A null-move line told as their plan, or null when its first move is not a concrete threat: a capture
// that wins material, or a move to a safe square that attacks the king or a more valuable piece.
function threatText(nullFen, threat) {
  const played = tryMove(nullFen, threat.move);
  if (!played || threat.mate != null) return null;
  const { chess, move } = played;
  const name = NAMES[move.piece];
  const victim = move.captured ? { type: move.captured, square: capturedSquare(move) } : null;
  if (victim && see(new Chess(nullFen), victim.square, move.color) > 0) {
    return { move, victim, text: `stops their plan to take ${yours(victim)} with their ${name}` };
  }
  if (see(chess, move.to, other(move.color)) > 0) return null;
  const attacked = attackedPieces(chess, move.to);
  const check = attacked.some((t) => t.type === 'k');
  const targets = attacked.filter((t) => t.type === 'k' || PIECE_VALUES[t.type] > PIECE_VALUES[move.piece] || (check && t.type !== 'p'));
  if (!targets.length) return null;
  const what = `${list(targets.map(yours))}${targets.length > 1 ? ' at once' : ''}`;
  const plan = victim ? `take ${yours(victim)} with their ${name}` : `move their ${name} to ${move.to}`;
  return { move, targets, text: `stops their plan to ${plan}, where it would attack ${what}` };
}

// Whether the threat still works after the move: the capture still wins, or the piece still lands safely and attacks a target.
function stillWorks(afterFen, threat, you) {
  const played = tryMove(afterFen, threat.move.from + threat.move.to + (threat.move.promotion ?? ''));
  if (!played) return false;
  const { chess, move } = played;
  if (threat.victim) {
    if (move.captured !== threat.victim.type) return false;
    return see(new Chess(afterFen), threat.victim.square, other(you)) > 0;
  }
  if (see(chess, move.to, you) > 0) return false;
  return attackedPieces(chess, move.to).some((t) => threat.targets.some((x) => x.square === t.square));
}

// Reasons are verb phrases so they read after "It" in an option and after "it" in a verdict.
// threatLines are the opponent's lines from the null-move search, when known; each one is checked
// here for a concrete threat, so an engine line that merely improves their position is not claimed.
export function moveReasons(fen, line, threatLines = []) {
  const played = tryMove(fen, line.move);
  if (!played) return [];
  const { chess: after, move } = played;
  const before = new Chess(fen);
  const you = move.color;
  const threats = hanging(before, you);
  const parts = [];

  if (after.isCheckmate()) parts.push({ tag: 'mate', text: 'is checkmate' });
  else if (line.mate > 0) parts.push({ tag: 'mate', text: `forces checkmate in ${line.mate} moves` });
  else if (matesNext(nullMoveFen(fen)) && !matesNext(after.fen())) parts.push({ tag: 'stops', text: 'stops their checkmate threat' });

  if (move.captured) {
    const victim = { type: move.captured, square: capturedSquare(move) };
    const { moves, material } = playOut(fen, line.pv);
    const retaken = moves[1]?.captured && moves[1].to === move.to;
    if (material >= PIECE_VALUES[victim.type]) parts.push({ tag: 'capture', text: `wins ${theirs(victim)}` });
    else if (material > 0) parts.push({ tag: 'capture', text: `takes ${theirs(victim)} and comes out ${points(material)} ahead` });
    else if (material === 0 && retaken) parts.push({ tag: 'capture', text: `trades: it takes ${theirs(victim)} and they take back` });
    else parts.push({ tag: 'capture', text: `takes ${theirs(victim)}` });
  }

  const moved = threats.find((t) => t.piece.square === move.from);
  if (moved && see(after, move.to, other(you)) <= 0) {
    const guard = exchange(after, move.to).defenders[0];
    const why = guard ? `${yours(guard)} defends it` : 'nothing attacks it there';
    parts.push({ tag: 'safe', text: `moves your ${NAMES[move.piece]} to safety on ${move.to} (${why})` });
  }
  const saved = threats.find((t) => t !== moved && after.get(t.piece.square)?.color === you && see(after, t.piece.square, other(you)) <= 0);
  if (saved && !move.captured) parts.push({ tag: 'protects', text: `protects ${yours(saved.piece)}` });

  const nullFen = threatLines.length ? nullMoveFen(fen) : null;
  const covered = [moved, saved].filter(Boolean).map((t) => t.piece.square);
  const stopped = (nullFen ? threatLines : [])
    .map((t) => threatText(nullFen, t))
    .find(
      (t) =>
        t &&
        !(move.captured && capturedSquare(move) === t.move.from) &&
        !(t.victim && covered.includes(t.victim.square)) &&
        !stillWorks(after.fen(), t, you) &&
        // The engine's own line is the check: if its reply still makes that capture, the threat is not stopped.
        !(t.victim && line.pv?.[1]?.slice(0, 4) === t.move.from + t.move.to),
    );
  if (stopped) parts.push({ tag: 'stopsThreat', text: stopped.text });

  if (after.inCheck() && !after.isCheckmate()) parts.push({ tag: 'check', text: 'gives check' });

  const targets = attackedPieces(after, move.to).filter(
    (t) => t.type !== 'k' && !before.attackers(t.square, you).includes(move.from) && see(after, t.square, you) > 0,
  );
  if (targets.length) parts.push({ tag: 'threat', text: `attacks ${list(targets.map(theirs))}` });

  const opening = Number(fen.split(' ')[5]) <= OPENING_MOVES;
  if (move.flags.includes('k') || move.flags.includes('q')) parts.push({ tag: 'castle', text: 'castles, so your king is safer' });
  else if (opening && ['n', 'b'].includes(move.piece) && move.from[1] === (you === 'w' ? '1' : '8')) {
    parts.push({ tag: 'develop', text: `develops your ${NAMES[move.piece]}` });
  } else if (opening && move.piece === 'p' && CENTRE.includes(move.to)) parts.push({ tag: 'centre', text: 'takes space in the centre' });

  const freed = pins(before, you).find(
    (p) => p.piece.square !== move.from && !(move.captured && capturedSquare(move) === p.by.square) && !pins(after, you).some((q) => q.piece.square === p.piece.square),
  );
  if (freed) parts.push({ tag: 'unpin', text: `frees ${yours(freed.piece)} from the pin by ${theirs(freed.by)}`, pin: freed });

  const guarded = defended(before, after, move, line);
  if (guarded) parts.push(guarded);

  const home = you === 'w' ? '1' : '8';
  const rights = before.getCastlingRights(you);
  const path = (files) => files.map((f) => f + home);
  const clears = (files) => {
    const squares = path(files);
    return squares.includes(move.from) && squares.every((sq) => !after.get(sq));
  };
  if (move.piece !== 'k' && ((rights.k && clears(['f', 'g'])) || (rights.q && clears(['b', 'c', 'd'])))) {
    parts.push({ tag: 'castlePrep', text: 'clears the way to castle' });
  }
  if (connected(after, you) && !connected(before, you)) parts.push({ tag: 'connect', text: 'connects your rooks, so they defend each other' });
  return parts.slice(0, 2);
}

// A piece of yours the moved piece now defends: one they attack that had fewer defenders than
// attackers, or one the engine's reply would attack and that would be lost if you had passed instead.
function defended(before, after, move, line) {
  const you = move.color;
  const them = other(you);
  const mine = pieces(after, you).filter((p) => p.type !== 'k' && p.square !== move.to && after.attackers(p.square, you).includes(move.to));
  for (const p of mine) {
    const attackers = before.attackers(p.square, them).length;
    // A piece that could be won before is told by "protects"; this is one that was outnumbered but not yet lost.
    if (attackers && before.attackers(p.square, you).length < attackers && see(before, p.square, them) <= 0 && see(after, p.square, them) <= 0) {
      return { tag: 'defends', text: `adds a defender to ${yours(p)}, which they attack` };
    }
  }
  const reply = line.pv?.[1] && tryMove(after.fen(), line.pv[1]);
  const nullFen = nullMoveFen(before.fen());
  if (!reply || reply.move.captured || !nullFen) return null;
  const passed = tryMove(nullFen, line.pv[1]);
  if (!passed) return null;
  for (const p of mine) {
    if (before.attackers(p.square, them).length) continue;
    if (!reply.chess.attackers(p.square, them).includes(reply.move.to) || see(reply.chess, p.square, them) > 0) continue;
    if (passed.chess.get(p.square)?.color === you && see(passed.chess, p.square, them) > 0) {
      return { tag: 'defends', text: `defends ${yours(p)} before their ${NAMES[reply.move.piece]} can attack it` };
    }
  }
  return null;
}

// Both rooks on the back rank with nothing between them.
function connected(chess, color) {
  const rank = color === 'w' ? '1' : '8';
  const files = 'abcdefgh';
  const rooks = pieces(chess, color).filter((p) => p.type === 'r' && p.square[1] === rank);
  if (rooks.length !== 2) return false;
  const [a, b] = rooks.map((r) => files.indexOf(r.square[0])).sort((x, y) => x - y);
  for (let i = a + 1; i < b; i++) if (chess.get(files[i] + rank)) return false;
  return true;
}

export function sentence(parts, { also = false } = {}) {
  return parts.map((p, i) => (p.tag === 'threat' && (i > 0 || also) ? `also ${p.text}` : p.text)).join(' and ');
}

// Explains a losing line from its PV; returns null rather than guess when the PV shows nothing concrete.
export function lossReason(fen, line) {
  if (line.mate < 0) return { text: -line.mate === 1 ? 'it lets them checkmate you next move' : `it lets them checkmate you in ${-line.mate} moves` };
  const { moves, material } = playOut(fen, line.pv);
  const [mine, reply] = moves;
  if (!mine) return null;
  if (mine.captured && reply?.captured && reply.to === mine.to && material < 0) {
    const got = PIECE_VALUES[mine.captured];
    const gave = PIECE_VALUES[mine.piece];
    const victim = { type: mine.captured, square: capturedSquare(mine) };
    const check = mine.san.includes('+') ? ' with check' : '';
    const tail = material === got - gave ? `you lose ${gave} for ${got}` : `you lose ${points(-material)}`;
    return { text: `it takes ${theirs(victim)}${check}, but their ${NAMES[reply.piece]} takes back: ${tail}`, gave, got };
  }
  if (reply?.captured) {
    const lost = { type: reply.captured, square: capturedSquare(reply) };
    const check = reply.san.includes('+') ? ' with check' : '';
    const tail = material < 0 ? `, and you lose ${points(-material)}` : '';
    return { text: `their ${NAMES[reply.piece]} takes ${yours(lost)}${check}${tail}` };
  }
  if (material < 0 && reply) return { text: `after they ${flip(playMove(reply))}, you lose ${points(-material)}` };
  return null;
}

// How far a line is from the best one, in words and pawns a beginner can follow.
// named adds the best move's notation, which the option details leave out for beginners.
export function scoreGap(fen, line, best, named = true) {
  if (line.move === best.move) return "the engine's top choice in this position";
  const bestSan = tryMove(fen, best.move)?.move.san ?? best.move;
  const name = named ? ` (${bestSan})` : '';
  if (line.mate < 0 && !(best.mate < 0)) return `it lets them force checkmate, and the best move${name} does not`;
  if (best.mate > 0 && !(line.mate > 0)) return `the best move${name} forces checkmate and this one does not`;
  if (best.mate > 0) {
    return line.mate === best.mate ? `it forces checkmate as fast as the best move${name}` : `it forces checkmate in ${line.mate} moves, the best move${name} in ${best.mate}`;
  }
  const loss = Math.max(0, lineValue(best) - lineValue(line)) / 100;
  // Beginners read halves more easily than tenths, and a tenth or two is no real difference.
  const pawns = named ? Math.round(loss * 10) / 10 : loss < 0.3 ? 0 : Math.max(0.5, Math.round(loss * 2) / 2);
  if (pawns === 0) return `about as good as the best move${name}`;
  return `about ${pawns} ${pawns === 1 ? 'pawn' : 'pawns'} worse than the best move${name}`;
}

// How the engine's line punishes a mistake, told from its reply; null when the line shows nothing concrete.
export function punishment(fen, line) {
  const { moves, material } = playOut(fen, line.pv);
  const [mine, reply] = moves;
  if (!mine || !reply) return null;
  const answer = `They answer ${reply.san}`;
  if (line.mate < 0) return reply.san.endsWith('#') ? `${answer}: checkmate.` : `${answer}, and they can force checkmate in ${-line.mate} moves.`;
  if (material >= 0) return null;
  const lose = `you lose ${points(-material)}`;
  if (mine.captured && reply.captured && reply.to === mine.to) {
    const got = PIECE_VALUES[mine.captured];
    const gave = PIECE_VALUES[mine.piece];
    return `${answer}, taking back on ${reply.to}: ${material === got - gave ? `you lose ${gave} for ${got}` : lose}.`;
  }
  if (!reply.captured) return `${answer}. After the moves that follow, ${lose}.`;
  const lost = { type: reply.captured, square: capturedSquare(reply) };
  const guarded = new Chess(mine.after).attackers(lost.square, mine.color).length > 0;
  let why = '';
  if (!guarded) why = ', because nothing defends it';
  else if (PIECE_VALUES[reply.piece] < PIECE_VALUES[lost.type]) why = `, because their ${NAMES[reply.piece]} is worth less than your ${NAMES[lost.type]}`;
  const verb = -material >= PIECE_VALUES[lost.type] ? 'wins' : 'takes';
  return `${answer}: it ${verb} ${yours(lost)}${why}. In the end ${lose}.`;
}

// Move texts are written for the side that moves; flip turns them round for the other side.
const flip = (text) => text.replace(/\b(your|their)\b/g, (w) => (w === 'your' ? 'their' : 'your'));

// A verb phrase with "you" as subject, as in "take their pawn on e5 with your bishop".
function playMove(move) {
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  const name = `your ${NAMES[move.piece]}`;
  let text = move.captured ? `take their ${NAMES[move.captured]} on ${capturedSquare(move)} with ${name}` : `move ${name} to ${move.to}`;
  if (move.promotion) text += ` and turn it into a ${NAMES[move.promotion]}`;
  if (move.san.endsWith('#')) text += ', which is checkmate';
  else if (move.san.includes('+')) text += ', giving check';
  return text;
}

// What a move is for, as "to ..." after playMove; null when the move says it all.
function aim(fen, uci, pv) {
  const part = moveReasons(fen, { move: uci, pv, mate: null }).find((p) => !['capture', 'check', 'mate'].includes(p.tag));
  if (!part) return null;
  if (part.tag === 'develop') return 'to bring it into play';
  if (part.tag === 'castle') return 'to keep your king safe';
  if (part.tag === 'safe') return 'to get it out of danger';
  return `to ${part.text.replace(/^(\w+?)s\b/, '$1')}`;
}

function plan(moves, i, pv) {
  const move = moves[i];
  const why = move.captured || move.san.includes('+') || move.san.includes('#') ? null : aim(move.before, pv[i], pv.slice(i));
  return why ? `${playMove(move)} ${why}` : playMove(move);
}

// plan, or null for a quiet move whose purpose cannot be told: a step without a reason teaches nothing.
function reasonedPlan(moves, i, pv) {
  const move = moves[i];
  if (i > 0 && moves[i - 1].san.includes('+') && !move.captured) return `${playMove(move)} ${move.piece === 'k' ? 'to get out of check' : 'to block the check'}`;
  const back = moves[i + 1]?.captured && moves[i + 1].to === move.to;
  const retake = i > 0 && moves[i - 1].captured && moves[i - 1].to === move.to;
  // A capture that is only the start of an even or losing trade needs a reason it does not show.
  if (move.captured && back && !retake && !move.san.includes('+') && PIECE_VALUES[move.captured] <= PIECE_VALUES[move.piece]) return null;
  if (move.captured || move.san.includes('+') || move.san.includes('#') || move.flags.includes('k') || move.flags.includes('q')) return plan(moves, i, pv);
  const why = aim(move.before, pv[i], pv.slice(i));
  return why ? `${playMove(move)} ${why}` : null;
}

const WHY_TEXT = {
  develop: (p) => p.text.replace('develops', 'brings') + ' into play',
  centre: () => 'puts a pawn in the centre, where it controls important squares',
  castle: () => 'castles: your king hides behind its pawns and your rook can join the game',
  check: () => 'gives check, so they must answer it first',
  threat: (p) => `${p.text}, so they must deal with that`,
  protects: (p) => `${p.text}, which was in danger`,
  unpin: ({ pin }) => `frees ${yours(pin.piece)}: it was stuck shielding ${yours(pin.behind)} from ${theirs(pin.by)}`,
  castlePrep: () => 'clears the last piece between your king and rook, so you can castle soon',
  connect: () => 'connects your rooks: with nothing between them, they guard each other',
  mate: (p) => (p.text === 'is checkmate' ? 'is checkmate: you win the game' : p.text),
};

// The first tag found in this order picks the rule of thumb.
const REMEMBER = [
  ['mate', 'Look at every check you can give: one of them may be checkmate.'],
  ['stops', LESSONS.mate],
  ['draw', 'When you are losing, look for endless checks or stalemate to save a draw.'],
  ['trade', 'Before you capture, count attackers and defenders.'],
  ['capture', LESSONS.undefended],
  ['safeThreat', LESSONS.safeSquareThreat],
  ['safe', LESSONS.hanging],
  ['protects', LESSONS.hanging],
  ['stopsThreat', 'Before you move, ask what they would do if it were their turn again. Stop that first.'],
  ['unpin', 'A pinned piece cannot move without exposing a bigger piece behind it. Free it before they attack it again.'],
  ['defends', LESSONS.defended],
  ['castle', LESSONS.castle],
  ['develop', 'Bring out your knights and bishops before you move the same piece twice.'],
  ['centre', 'Start with a pawn in the centre: it opens the way for your other pieces.'],
  ['castlePrep', LESSONS.castle],
  ['threat', LESSONS.checksCapturesThreats],
  ['check', LESSONS.checksCapturesThreats],
  ['connect', 'Once your king is safe, connect your rooks so they guard each other and can reach open lines.'],
];

export const DEEPER_REASON = 'The engine prefers this for a deeper reason.';

function goodWhy(parts) {
  if (!parts.length) return [`${DEEPER_REASON} Compare it with the other options on the board.`];
  return parts.slice(0, 3).map((p, i) => `It ${i ? 'also ' : ''}${(WHY_TEXT[p.tag] ?? ((x) => x.text))(p)}.`);
}

const LOOK_AHEAD = 'Look at what their next move attacks before you choose your own.';

// When their capture is answered by your recapture and the line stops capturing there, the two moves
// are told together with what the trade gives, as in "your pawn on d4 takes it back".
function tradeText(moves) {
  const [, reply, next, after] = moves;
  if (!reply?.captured || !next?.captured || next.to !== reply.to || (after?.captured && after.to === reply.to)) return null;
  const lost = { type: reply.captured, square: capturedSquare(reply) };
  const head = `If they take ${yours(lost)} with their ${NAMES[reply.piece]}, ${yours({ type: next.piece, square: next.from })} takes it back.`;
  const won = PIECE_VALUES[reply.piece];
  const gave = PIECE_VALUES[reply.captured];
  if (won > gave) return `${head} You win a ${NAMES[reply.piece]} for a ${NAMES[reply.captured]}.`;
  return won === gave ? `${head} It is an even trade.` : null;
}

function goodAhead(fen, line) {
  const moves = lineMoves(fen, line.pv, 4);
  const [mine, reply, next] = moves;
  if (!mine) return LOOK_AHEAD;
  if (new Chess(mine.after).isCheckmate()) return 'The game is over. Before every move, look for a check like this one.';
  const out = [];
  if (line.mate > 0) out.push(`Whatever they do, you can force checkmate in ${line.mate} moves.`);
  const trade = tradeText(moves);
  if (trade) return [...out, trade].join(' ');
  let step = null;
  if (reply) {
    const back = mine.captured && reply.captured && reply.to === mine.to;
    step = back ? `take back with their ${NAMES[reply.piece]}` : reasonedPlan(moves, 1, line.pv);
    if (step) out.push(`They will probably ${back ? step : flip(step)}.`);
  }
  const yourNext = next && reasonedPlan(moves, 2, line.pv);
  if (yourNext) out.push(`${step ? 'Then' : 'After their reply,'} you can ${yourNext}.`);
  if (out.length) return out.slice(0, 2).join(' ');
  if (!reply) return LOOK_AHEAD;
  const targets = attackedPieces(new Chess(reply.after), reply.to).filter((t) => t.type !== 'k');
  const attacks = targets.length ? `, which attacks ${list(targets.map(yours))}` : ', which does not attack anything yet';
  return `Their most likely reply is to ${flip(playMove(reply))}${attacks}.`;
}

// lineMoves of a mistake's line, and whether its reply takes back the piece that just captured.
function mistakeMoves(fen, line) {
  const [mine, reply] = lineMoves(fen, line.pv, 2);
  return { mine, reply, back: Boolean(mine?.captured && reply?.captured && reply.to === mine.to) };
}

function mistakeWhy(fen, line, best, parts, loss, ignore) {
  const { mine, reply, back } = mistakeMoves(fen, line);
  const out = [];
  if (parts.length) out.push(`It ${sentence(parts)}.`);
  else if (ignore) out.push('It looks like a calm, normal move.');
  const lost = reply?.captured && { type: reply.captured, square: capturedSquare(reply) };
  if (line.mate < 0) out.push(ignore ? 'But it ignores their checkmate threat.' : 'But it lets them give checkmate.');
  else if (back && loss?.gave) out.push(`But ${yours({ type: mine.piece, square: mine.to })} is not safe there: they can take it back.`);
  else if (lost && ignore) out.push(`But it ignores their threat to ${yours(lost)}.`);
  else if (lost && loss) out.push(`But then their ${NAMES[reply.piece]} can take ${yours(lost)}.`);
  else if (loss?.text.startsWith('it ')) out.push(`But ${loss.text}.`);
  else out.push('But it gives them a much better game.');
  if (best.mate > 0 && !(line.mate > 0)) out.push('It also misses a way to checkmate them.');
  else if (playOut(fen, best.pv).material >= 3 && playOut(fen, line.pv).material <= 0) out.push('It also misses a chance to win material.');
  return out;
}

function mistakeAhead(fen, line, best) {
  const { material } = playOut(fen, line.pv);
  const { mine, reply, back } = mistakeMoves(fen, line);
  if (!reply) return 'Before you play a move, look at what they can do next.';
  const first = `If you play this, they will ${back ? `take back with their ${NAMES[reply.piece]}` : flip(playMove(reply))}.`;
  if (line.mate < 0) return reply.san.endsWith('#') ? first.replace(', which is checkmate.', '. That is checkmate.') : `${first} After that they can force checkmate.`;
  if (back && material === PIECE_VALUES[mine.captured] - PIECE_VALUES[mine.piece]) {
    return `${first} You give your ${NAMES[mine.piece]} for a ${NAMES[mine.captured]}.`;
  }
  if (material < 0) return `${first} In the end you lose ${points(-material)}.`;
  const pawns = Math.max(1, Math.round((lineValue(best) - lineValue(line)) / 100));
  return `${first} The best move would leave you about ${pawns} ${pawns === 1 ? 'pawn' : 'pawns'} better off.`;
}

function mistakeRemember(line, loss, ignore) {
  if (line.mate < 0) return 'Before every move, ask: can they give checkmate next?';
  if (loss?.gave === 3 && loss.got === 1) return LESSONS.pieceForPawn;
  if (loss?.gave) return 'Before you capture, count attackers and defenders.';
  if (ignore) return LESSONS.hanging;
  return 'Check every move: can they take something for free?';
}

// option is a coach option: its label, the position, its line, the best line there, and the parts
// (a good move's reasons) or kind and loss (a mistake's lossReason) when tutorReport made it.
// why, ahead and remember are plain words for beginners; moves holds the line for "Show the moves".
export function optionDetails({ label, fen, line, best, parts, kind, loss }) {
  const mistake = label === 'Tempting mistake';
  const own = parts ?? moveReasons(fen, line);
  const tags = own.map((p) => (p.tag === 'capture' && p.text.startsWith('trades') ? 'trade' : p.tag));
  if (tags.includes('safe') && (tags.includes('threat') || tags.includes('check'))) tags.push('safeThreat');
  const ignore = kind === 'ignore';
  return {
    verdict: `${label}: ${scoreGap(fen, line, best, false)}.`,
    why: mistake ? mistakeWhy(fen, line, best, own, loss ?? lossReason(fen, line), ignore) : goodWhy(own),
    ahead: mistake ? mistakeAhead(fen, line, best) : goodAhead(fen, line),
    remember: mistake ? mistakeRemember(line, loss ?? lossReason(fen, line), ignore) : (REMEMBER.find(([tag]) => tags.includes(tag))?.[1] ?? LESSONS.checksCapturesThreats),
    moves: lineMoves(fen, line.pv),
  };
}

function captureOrder(chess) {
  const count = (square) => exchange(chess, square).defenders;
  return (a, b) => {
    const value = PIECE_VALUES[b.captured] - PIECE_VALUES[a.captured];
    if (value) return value;
    const da = count(capturedSquare(a));
    const db = count(capturedSquare(b));
    if (da.length !== db.length) return da.length - db.length;
    // A recapture by a far-away queen is the easiest one for a beginner to miss.
    return SEE_VALUES[db.at(-1)?.type ?? 'p'] - SEE_VALUES[da.at(-1)?.type ?? 'p'];
  };
}

// Natural-looking moves a beginner might play, most tempting first. Each has a line when the real
// MultiPV search already scored it; otherwise main.js searches it with searchmoves.
export function mistakeCandidates(fen, realLines, nullLines) {
  if (!realLines?.length) return [];
  const chess = new Chess(fen);
  const you = chess.turn();
  const good = new Set(goodLines(realLines).map((l) => l.move));
  const known = (uci) => realLines.find((l) => l.move === uci);
  const uci = (m) => m.from + m.to + (m.promotion ?? '');
  const legal = chess.moves({ verbose: true }).filter((m) => !good.has(uci(m)) && (!m.promotion || m.promotion === 'q'));
  const threat = hanging(chess, you)[0];
  const isCheck = (m) => m.san.includes('+') || m.san.includes('#');
  const byCapture = captureOrder(chess);
  const out = [];
  const add = (kind, m) => {
    if (!out.some((c) => c.moves.length === 1 && c.moves[0] === uci(m))) out.push({ kind, moves: [uci(m)], line: known(uci(m)) });
  };

  const mating = (nullLines ?? []).filter((l) => l.mate === 1).map((l) => l.move);
  if (mating.length) {
    const mateAfter = (m) => {
      const fenAfter = tryMove(fen, uci(m)).chess.fen();
      return mating.find((mate) => tryMove(fenAfter, mate)?.chess.isCheckmate());
    };
    // Every such move loses to mate in one, so no search is needed; a developing move is the most natural example.
    const home = you === 'w' ? '1' : '8';
    const natural = (m) => (m.from[1] !== home ? 2 : m.piece === 'n' ? 0 : m.piece === 'b' ? 1 : 2);
    const ignoring = legal.filter((m) => !m.captured && !isCheck(m) && mateAfter(m)).sort((a, b) => natural(a) - natural(b));
    if (ignoring.length) {
      const m = ignoring[0];
      const mate = mateAfter(m);
      out.push({ kind: 'ignore', moves: [uci(m)], line: { move: uci(m), scoreCp: null, mate: -1, pv: [uci(m), mate] } });
    }
  }
  if (threat) {
    const own = legal.filter((m) => m.from === threat.piece.square);
    for (const m of own.filter((m) => m.captured && !isCheck(m)).sort(byCapture)) add('capture', m);
    const ignoring = legal.filter((m) => !m.captured && !isCheck(m) && ignores(fen, uci(m), threat));
    const listed = realLines.find((l) => ignoring.some((m) => uci(m) === l.move));
    if (listed && !mating.length) out.push({ kind: 'ignore', moves: [listed.move], line: listed });
    else if (ignoring.length && !mating.length) out.push({ kind: 'ignore', moves: ignoring.map(uci) });
    for (const m of legal.filter(isCheck)) add('check', m);
    for (const m of legal.filter((m) => m.captured && !isCheck(m)).sort(byCapture)) add('capture', m);
    for (const m of own.filter((m) => !m.captured && !isCheck(m))) {
      const played = tryMove(fen, uci(m));
      if (see(played.chess, m.to, other(you)) > 0) add('unsafe', m);
    }
  } else {
    for (const m of legal.filter((m) => m.captured || isCheck(m)).sort((a, b) => (a.captured && b.captured ? byCapture(a, b) : a.captured ? -1 : 1))) {
      add(isCheck(m) ? 'check' : 'capture', m);
    }
  }
  // A stalemating move needs no search: it ends the game at once, so its score is exactly 0.
  const stalemate = lineValue(realLines[0]) >= LOSING_CP ? legal.find((m) => stalemates(fen, uci(m))) : null;
  if (stalemate) out.unshift({ kind: 'stalemate', moves: [uci(stalemate)], line: { move: uci(stalemate), scoreCp: 0, mate: null, pv: [uci(stalemate)] } });
  return out.slice(0, MAX_CANDIDATES);
}

// candidates are mistakeCandidates entries with the line found for them (searchmoves picks the best of moves).
// For a losing player a good line that draws by perpetual check, stalemate or repetition is named as such.
// nullLines are the opponent's lines if the player passed, used to say which threat a good move stops.
export function tutorOptions(fen, realLines, candidates, savingDraw = false, nullLines = null) {
  const best = lineValue(realLines[0]);
  const san = (uci) => tryMove(fen, uci)?.move.san ?? uci;
  const you = new Chess(fen).turn();
  const good = goodLines(realLines).map((line, i) => {
    const draw = savingDraw ? drawKind(fen, line, you) : null;
    const parts = draw ? [{ tag: 'draw', text: SAVING_TEXT[draw] }] : moveReasons(fen, line, nullLines ?? []);
    const passive = i > 0 && parts.length === 1 && parts[0].tag === 'safe';
    let text = parts.length ? `It ${sentence(parts)}` : DEEPER_REASON.slice(0, -1);
    if (passive) text += ', but it does not attack anything';
    return { label: GOOD_LABELS[i], move: line.move, san: san(line.move), parts, text: `${text}.`, line };
  });

  const losing = [];
  for (const c of candidates ?? []) {
    if (!c.line || best - lineValue(c.line) < MISTAKE_LOSS) continue;
    const reason = c.kind === 'stalemate' ? { text: `it ${ESCAPE_TEXT.stalemate}` } : lossReason(fen, c.line);
    if (!reason) continue;
    losing.push({ kind: c.kind, move: c.line.move, san: san(c.line.move), reason, line: c.line });
  }
  const mistakes = [];
  for (const m of losing) if (mistakes.length < MAX_MISTAKES && !mistakes.some((x) => x.kind === m.kind)) mistakes.push(m);
  for (const m of losing) if (mistakes.length < MAX_MISTAKES && !mistakes.includes(m)) mistakes.push(m);
  return { good, mistakes };
}

// Only state the SEE number when the engine's own threat line captures there, gains for them,
// and its played-out material matches SEE within NUMBER_TOLERANCE.
export function engineAgrees(nullFen, nullLines, realLines, square, gain) {
  const line = nullLines?.find((l) => l.move.slice(2, 4) === square);
  const real = realLines?.[0];
  if (!line || !real || line.mate != null || real.mate != null) return false;
  if (line.scoreCp + real.scoreCp <= 0) return false;
  return Math.abs(playOut(nullFen, line.pv).material - gain) <= NUMBER_TOLERANCE;
}

function exchangeText(info, agreed) {
  const { piece, attackers, defenders, gain } = info;
  const attacker = attackers[0];
  const value = PIECE_VALUES[piece.type];
  const cost = PIECE_VALUES[attacker.type];
  if (!defenders.length) {
    return `${capitalise(theirs(attacker))} attacks ${yours(piece)} and nothing defends it${agreed ? `: if they take it, you lose ${points(gain)}` : ''}.`;
  }
  if (cost < value) {
    const head = `${capitalise(theirs(attacker))} (worth ${cost}) attacks ${yours(piece)} (worth ${value}).`;
    const trade = agreed
      ? gain === value - cost
        ? `if they take and you take back, you still trade ${value} for ${cost}: you lose ${points(gain)}`
        : `if they take, you still lose ${points(gain)}`
      : `their ${NAMES[attacker.type]} is worth less than your ${NAMES[piece.type]}`;
    return `${head} ${capitalise(yours(defenders[0]))} defends it, but ${trade}. A piece attacked by a cheaper piece is not safe just because it is defended.`;
  }
  const count = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  return `${capitalise(theirs(attacker))} attacks ${yours(piece)}. It is attacked ${count(attackers.length)} and defended ${count(defenders.length)}${agreed ? `, so you lose ${points(gain)}` : ''}.`;
}

function safeText(attacker, info) {
  const trade = info.gain === 0 ? 'it is an even trade' : 'they lose more than they win';
  return `${capitalise(theirs(attacker))} attacks ${yours(info.piece)}, but it is safe for now: ${yours(info.defenders[0])} defends it, so if they take, you take back and ${trade}.`;
}

export function pickLesson({ inCheck, mate, fork, threat, good, mistakes, opening, ahead, defendedOnly }) {
  const tags = (o) => o?.parts.map((p) => p.tag) ?? [];
  const pieceForPawn = mistakes.some((m) => m.reason.gave >= 3 && m.reason.got === 1);
  if (good.some((o) => tags(o).includes('draw'))) return LESSONS.saveDraw;
  if (inCheck) return LESSONS.check;
  if (mate) return LESSONS.mate;
  if (fork) return LESSONS.fork;
  if (threat) {
    if (good.some((o) => tags(o).includes('safe') && tags(o).some((t) => t === 'threat' || t === 'check'))) return LESSONS.safeSquareThreat;
    if (threat.defenders.length && PIECE_VALUES[threat.attackers[0].type] < PIECE_VALUES[threat.piece.type]) return LESSONS.cheaperAttacker;
    if (pieceForPawn) return LESSONS.pieceForPawn;
    return LESSONS.hanging;
  }
  if (defendedOnly) return LESSONS.defended;
  const best = tags(good[0]);
  if (best.includes('castle')) return LESSONS.castle;
  if (opening && best.includes('develop')) return LESSONS.develop;
  if (ahead && best.includes('capture') && good[0].parts.some((p) => p.text.startsWith('trades'))) return LESSONS.tradeAhead;
  if (pieceForPawn) return LESSONS.pieceForPawn;
  return LESSONS.checksCapturesThreats;
}

function forkAfter(fen, uci) {
  const played = tryMove(fen, uci);
  if (!played) return null;
  const { chess, move } = played;
  const piece = { type: move.promotion ?? move.piece };
  const targets = attackedPieces(chess, move.to);
  if (!isFork(piece, targets)) return null;
  const big = targets.filter((t) => t.type === 'k' || PIECE_VALUES[t.type] > PIECE_VALUES[piece.type]);
  return { piece: piece.type, to: move.to, targets: big };
}

function situation(move, analysis) {
  const after = new Chess(move.after);
  const you = other(move.color);
  const mover = move.flags.includes('k') || move.flags.includes('q') ? null : move.to;
  const nullFen = nullMoveFen(move.after);
  const threatLines = nullFen ? findThreats(analysis.real, analysis.nullMove) ?? [] : [];
  const mate = threatLines.some((l) => l.mate > 0);
  const described = nullFen ? threatLines.filter((l) => describeThreat(nullFen, l)) : [];
  const attacked = mover ? attackedPieces(after, mover).filter((t) => t.type === 'k' || see(after, t.square, move.color) > 0) : [];
  const fork = mover && attacked.length >= 2 && isFork({ type: after.get(mover).type }, attacked) ? attacked : null;
  const forkThreat = mate || fork ? null : described.map((l) => forkAfter(nullFen, l.move)).find(Boolean) ?? null;
  const threats = hanging(after, you);
  const defendedOnly = mover
    ? attackedPieces(after, mover)
        .filter((t) => t.type !== 'k')
        .map((t) => exchange(after, t.square))
        .filter((e) => e.gain <= 0 && e.defenders.length)
    : [];
  return { after, you, mover, nullFen, mate, described, fork, forkThreat, threats, defendedOnly, inCheck: after.inCheck() };
}

function question(s, base) {
  if (s.inCheck) return 'You are in check. You can move your king, block the check, or take the checking piece. Which one keeps you safest?';
  if (s.mate) return 'They threaten checkmate. Which move stops it?';
  if (s.fork) return `Their ${NAMES[s.after.get(s.mover).type]} attacks two of your pieces at once. Can you save both, or which one matters more?`;
  if (s.forkThreat) return `If their ${NAMES[s.forkThreat.piece]} goes to ${s.forkThreat.to}, it attacks two of your pieces at once. Which move stops that?`;
  const top = s.threats[0];
  if (top) {
    const attacker = NAMES[top.attackers[0].type];
    const name = yours(top.piece);
    if (PIECE_VALUES[top.attackers[0].type] < PIECE_VALUES[top.piece.type]) {
      return `${capitalise(name)} is attacked by a ${attacker}. Can you find a safe square for it that also attacks something?`;
    }
    if (!top.defenders.length) return `${capitalise(name)} is attacked and not defended. Can you move it, defend it, or make a bigger threat?`;
    return `${capitalise(name)} is attacked more times than it is defended. How can you keep it?`;
  }
  if (s.described.length) return 'They have a threat (see the red arrow). Which move stops it?';
  if (base.marks.length) return 'One of their pieces is no longer defended. Can you win it safely?';
  if (s.defendedOnly.length) return `Their ${NAMES[s.after.get(s.mover).type]} attacks ${yours(s.defendedOnly[0].piece)}. Is it really in danger? Count who attacks it and who defends it.`;
  return 'Before you move, check: can you give a check, make a capture, or create a threat?';
}

function whyItMatters(s, analysis) {
  const out = [];
  if (s.inCheck) out.push('You are in check, so you must answer it before anything else.');
  if (s.mate) out.push('Checkmate ends the game, so stopping it matters more than any piece.');
  if (s.fork) {
    const name = theirs({ type: s.after.get(s.mover).type, square: s.mover });
    out.push(`${capitalise(name)} attacks ${list(s.fork.map(yours))}. That is a fork (one piece attacks two): you can usually save only one.`);
  }
  if (s.forkThreat) {
    const { piece, to, targets } = s.forkThreat;
    out.push(`If their ${NAMES[piece]} goes to ${to}, it attacks ${list(targets.map(yours))} at once. That is a fork (one piece attacks two): you could save only one.`);
  }
  for (const info of s.fork ? [] : s.threats.slice(0, 2)) {
    const agreed = engineAgrees(s.nullFen, analysis.nullMove, analysis.real, info.piece.square, info.gain);
    out.push(exchangeText(info, agreed));
  }
  if (!s.threats.length) {
    for (const info of s.defendedOnly.slice(0, 1)) out.push(safeText({ type: s.after.get(s.mover).type, square: s.mover }, info));
  }
  if (!out.length) out.push('None of your pieces is in danger right now, so you are free to follow your own plan.');
  return out;
}

// analysis as for coachReport, plus candidates (mistakeCandidates with their lines) once searched,
// drawn (the position is a known draw) and before (the player's score before the bot's move, if known).
// Without candidates the answer is 'pending'.
export function tutorReport(move, analysis) {
  const base = coachReport(move, analysis);
  if (typeof analysis !== 'object' || !analysis.real?.length) return base;
  const s = situation(move, analysis);
  if (s.after.isGameOver()) return base;
  // The engine's "No direct threat." would contradict a piece that SEE shows can be won.
  const lines = base.lines.filter((l) => l.kind !== 'tip' && !(l.kind === 'safe' && s.threats.length));
  if (analysis.drawn) lines.push({ text: drawnText(move.after), kind: 'info' });
  const view = { lines, arrows: base.arrows, marks: base.marks, question: question(s, base), answer: 'pending' };
  if (!analysis.candidates) return view;

  const fen = move.after;
  const { good, mistakes } = tutorOptions(fen, analysis.real, analysis.candidates, wasLosing(fen, analysis.before), analysis.nullMove);
  const answer = [{ text: 'Why it matters', kind: 'heading' }];
  for (const text of whyItMatters(s, analysis)) answer.push({ text, kind: 'info' });
  answer.push({ text: 'Your options', kind: 'heading' });
  const best = analysis.real[0];
  for (const o of good) answer.push({ text: `${o.label}: ${o.san}. ${o.text}`, kind: 'good', option: { label: o.label, san: o.san, reason: o.text, move: o.move, fen, line: o.line, best, parts: o.parts } });
  for (const m of mistakes) {
    const head = m.kind === 'ignore' ? `Ignoring it (for example ${m.san})` : m.san;
    const reason = `${capitalise(m.reason.text)}.`;
    const option = { label: 'Tempting mistake', san: head, reason, move: m.kind === 'ignore' ? null : m.move, fen, line: m.line, best, kind: m.kind, loss: m.reason };
    answer.push({ text: `Tempting mistake: ${head}. ${reason}`, kind: 'mistake', option });
  }
  answer.push({ text: 'Lesson', kind: 'heading' });
  const lesson = pickLesson({
    inCheck: s.inCheck,
    mate: s.mate,
    fork: s.fork || s.forkThreat,
    threat: s.threats[0],
    good,
    mistakes,
    opening: Number(fen.split(' ')[5]) <= OPENING_MOVES,
    ahead: (s.you === 'w' ? 1 : -1) * materialBalance(s.after.board()) >= 2,
    defendedOnly: s.defendedOnly.length > 0,
  });
  answer.push({ text: lesson, kind: 'lesson' });

  const arrows = [];
  const add = (uci, color) => {
    if (!arrows.some((a) => a.from === uci.slice(0, 2) && a.to === uci.slice(2, 4))) arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), color });
  };
  good.forEach((o, i) => add(o.move, i === 0 ? 'best' : 'green'));
  for (const m of mistakes) if (m.kind !== 'ignore') add(m.move, 'orange');
  return { ...view, answer: { lines: answer, arrows } };
}

export function verdictLabel(loss, allowsMate = false) {
  if (allowsMate) return 'Blunder';
  return VERDICTS.find((v) => loss <= v.max)?.label ?? 'Blunder';
}

// fen is the position before the player's move, lines the real MultiPV lines there, userLine the
// line for the move they played (from those lines or a searchmoves search), repeats whether the move
// makes the third repetition.
export function verdictReport(fen, uci, lines, userLine, repeats = false) {
  const played = tryMove(fen, uci);
  const best = lines[0];
  const escape = escapeKind(fen, uci, best, userLine, repeats);
  // The engine sees only the FEN, not the game's earlier positions, so it can score a third repetition as winning.
  const loss = Math.max(0, lineValue(best) - (escape ? 0 : lineValue(userLine)));
  const allowsMate = userLine.mate < 0 && !(best.mate < 0);
  const label = best.move === uci && !escape ? 'Best' : verdictLabel(loss, allowsMate);
  const head = `Your move ${played.move.san}: ${label}.`;
  const own = moveReasons(fen, userLine);
  if (label === 'Best') return { label, loss, text: own.length ? `${head} It ${sentence(own)}.` : head };

  const bestSan = tryMove(fen, best.move).move.san;
  const bestParts = moveReasons(fen, best);
  if (label === 'Mistake' || label === 'Blunder') {
    const reason = escape ? { text: `Careful: this move ${ESCAPE_TEXT[escape]}` } : lossReason(fen, userLine);
    const why = reason ? ` ${capitalise(reason.text)}.` : '';
    const better = bestParts.length ? `: it ${sentence(bestParts)}` : '';
    return { label, loss, text: `${head}${why} ${bestSan} was best${better}.` };
  }
  const tags = new Set(own.map((p) => p.tag));
  const extra = bestParts.filter((p) => !tags.has(p.tag));
  const mine = own.length ? ` It ${sentence(own)}.` : '';
  const better = extra.length ? `: it ${sentence(extra, { also: own.length > 0 })}` : '';
  return { label, loss, text: `${head}${mine} ${bestSan} was better${better}.` };
}
