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

export function goodLines(realLines) {
  if (!realLines?.length) return [];
  const best = lineValue(realLines[0]);
  return realLines.filter((l) => lineValue(l) >= best - GOOD_MARGIN).slice(0, MAX_GOOD);
}

// Reasons are verb phrases so they read after "It" in an option and after "it" in a verdict.
export function moveReasons(fen, line) {
  const played = tryMove(fen, line.move);
  if (!played) return [];
  const { chess: after, move } = played;
  const before = new Chess(fen);
  const you = move.color;
  const threats = hanging(before, you);
  const parts = [];

  if (after.isCheckmate()) parts.push({ tag: 'mate', text: 'is checkmate' });
  else if (line.mate > 0) parts.push({ tag: 'mate', text: `forces checkmate in ${line.mate} moves` });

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

  if (!parts.length && !hanging(after, you).length) parts.push({ tag: 'solid', text: 'keeps all your pieces safe' });
  return parts.slice(0, 2);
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
  if (material < 0 && reply) return { text: `after their reply ${reply.san} you lose ${points(-material)}` };
  return null;
}

// How far a line is from the best one, in words and pawns a beginner can follow.
export function scoreGap(fen, line, best) {
  if (line.move === best.move) return "the engine's top choice in this position";
  const bestSan = tryMove(fen, best.move)?.move.san ?? best.move;
  if (line.mate < 0 && !(best.mate < 0)) return `it lets them force checkmate, and the best move (${bestSan}) does not`;
  if (best.mate > 0 && !(line.mate > 0)) return `the best move (${bestSan}) forces checkmate and this one does not`;
  if (best.mate > 0) {
    return line.mate === best.mate ? `it forces checkmate as fast as the best move (${bestSan})` : `it forces checkmate in ${line.mate} moves, the best move (${bestSan}) in ${best.mate}`;
  }
  const pawns = Math.round(Math.max(0, lineValue(best) - lineValue(line)) / 10) / 10;
  if (pawns === 0) return `about as good as the best move (${bestSan})`;
  return `about ${pawns} ${pawns === 1 ? 'pawn' : 'pawns'} worse than the best move (${bestSan})`;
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

// option is a coach option: its label, the position, its line and the best line there.
export function optionDetails({ label, fen, line, best, reason }) {
  const mistake = label === 'Tempting mistake';
  const parts = mistake ? moveReasons(fen, line).filter((p) => p.tag !== 'solid') : [];
  return {
    verdict: `${label}: ${scoreGap(fen, line, best)}.`,
    does: mistake ? (parts.length ? `It ${sentence(parts)}.` : null) : reason,
    punish: mistake ? punishment(fen, line) : null,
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
export function tutorOptions(fen, realLines, candidates, savingDraw = false) {
  const best = lineValue(realLines[0]);
  const san = (uci) => tryMove(fen, uci)?.move.san ?? uci;
  const you = new Chess(fen).turn();
  const good = goodLines(realLines).map((line, i) => {
    const draw = savingDraw ? drawKind(fen, line, you) : null;
    const parts = draw ? [{ tag: 'draw', text: SAVING_TEXT[draw] }] : moveReasons(fen, line);
    const passive = i > 0 && parts.length === 1 && parts[0].tag === 'safe';
    let text = parts.length ? `It ${sentence(parts)}` : 'The engine rates it close to the best move';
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
  const { good, mistakes } = tutorOptions(fen, analysis.real, analysis.candidates, wasLosing(fen, analysis.before));
  const answer = [{ text: 'Why it matters', kind: 'heading' }];
  for (const text of whyItMatters(s, analysis)) answer.push({ text, kind: 'info' });
  answer.push({ text: 'Your options', kind: 'heading' });
  const best = analysis.real[0];
  for (const o of good) answer.push({ text: `${o.label}: ${o.san}. ${o.text}`, kind: 'good', option: { label: o.label, san: o.san, reason: o.text, move: o.move, fen, line: o.line, best } });
  for (const m of mistakes) {
    const head = m.kind === 'ignore' ? `Ignoring it (for example ${m.san})` : m.san;
    const reason = `${capitalise(m.reason.text)}.`;
    const option = { label: 'Tempting mistake', san: head, reason, move: m.kind === 'ignore' ? null : m.move, fen, line: m.line, best };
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
