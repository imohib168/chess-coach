import { Chess } from 'chess.js';
import { lineValue } from './bot.js';
import { attackedPieces, capitalise, capturedSquare, coachReport, isFork, other, theirs, yours } from './coach.js';
import { ESCAPE_TEXT, LOSING_CP, SAVING_TEXT, drawKind, escapeKind, wasLosing } from './draws.js';
import { fromUci } from './game.js';
import { GOOD_MARGIN, LESSONS, MISTAKE_LOSS, hanging, lossReason, moveReasons, playOut, punishment, scoreGap, sentence, verdictLabel, verdictReport } from './reasoning.js';

export const LABELS = ['Best', 'Good', 'Inaccuracy', 'Mistake', 'Blunder'];
// A move scores 100 with no loss and 0 at a blunder's 300 cp; accuracy is the average score.
export const ZERO_SCORE_LOSS = 300;
// How much better the position must have become after their move to count as a chance for the player.
export const CHANCE_GAIN = 200;

export const CATEGORY_LESSONS = {
  'Allowed checkmate': LESSONS.mate,
  'Walked into a fork': LESSONS.fork,
  'Ignored their threat': LESSONS.safeSquareThreat,
  'Left a piece hanging': LESSONS.hanging,
  'Bad trade': LESSONS.defended,
  'Missed a win': 'After each of their moves, look for what they left undefended: checks and captures first.',
  'Missed a draw': LESSONS.saveDraw,
  'Let them escape': LESSONS.escape,
  Other: LESSONS.checksCapturesThreats,
};

export function moveScore(loss) {
  return 100 * Math.max(0, 1 - loss / ZERO_SCORE_LOSS);
}

function san(fen, uci) {
  try {
    return new Chess(fen).move(fromUci(uci)).san;
  } catch {
    return uci;
  }
}

// prevOwn is the line for the player's previous move, which scores the position before their reply.
// A big swing alone is not enough: saving a piece they forgot to take is no win, so the best line
// must also win material.
export function missedChance(prevOwn, entry) {
  const { fen, best, own, uci, verdict } = entry;
  if (uci === best.move || own.mate > 0 || verdict.loss < MISTAKE_LOSS) return false;
  if (best.mate > 0) return !(prevOwn?.mate > 0);
  const before = prevOwn ? lineValue(prevOwn) : 0;
  return best.mate == null && lineValue(best) - before >= CHANCE_GAIN && playOut(fen, best.pv).material >= CHANCE_GAIN / 100;
}

// The player was lost, the best line drew by perpetual check, stalemate or repetition, and their move
// went back to losing. Returns the kind of draw that was missed.
export function missedDraw(prevOwn, entry) {
  const { fen, best, own, uci, verdict } = entry;
  if (uci === best.move || verdict.loss < MISTAKE_LOSS || lineValue(own) > -LOSING_CP) return null;
  if (!wasLosing(fen, prevOwn ? lineValue(prevOwn) : null)) return null;
  return drawKind(fen, best, new Chess(fen).turn());
}

export function mistakeCategory(fen, own, best, missed = false) {
  if (missed) return 'Missed a win';
  if (own.mate < 0 && !(best.mate < 0)) return 'Allowed checkmate';
  const { moves, material } = playOut(fen, own.pv);
  const [mine, reply] = moves;
  if (!mine) return 'Other';
  if (mine.captured && reply?.captured && reply.to === mine.to && material < 0) return 'Bad trade';
  if (reply && isFork({ type: reply.promotion ?? reply.piece }, attackedPieces(new Chess(reply.after), reply.to))) return 'Walked into a fork';
  const threatened = hanging(new Chess(fen), mine.color).map((t) => t.piece.square);
  if (reply?.captured) return threatened.includes(capturedSquare(reply)) ? 'Ignored their threat' : 'Left a piece hanging';
  const left = hanging(new Chess(mine.after), mine.color);
  if (left.some((t) => threatened.includes(t.piece.square))) return 'Ignored their threat';
  return left.length ? 'Left a piece hanging' : 'Other';
}

function lossText(fen, own, best, loss) {
  const reason = lossReason(fen, own);
  if (reason) return `${capitalise(reason.text)}.`;
  if (best.mate > 0) return 'It lets a forced checkmate slip away.';
  return `It loses about ${Math.max(1, Math.round(loss / 100))} points.`;
}

function chanceText(fen, best) {
  const parts = moveReasons(fen, best);
  return `You missed ${san(fen, best.move)}${parts.length ? `: it ${parts.map((p) => p.text).join(' and ')}` : ''}.`;
}

// entries are the player's moves in order: { ply, number, color, san, fen, uci, verdict, best, own, repeats },
// verdict being null for a move not analysed yet and repeats whether the move made a third repetition.
export function reviewGame(entries) {
  const counts = Object.fromEntries(LABELS.map((label) => [label, 0]));
  const scores = [];
  const moments = [];
  let prevOwn = null;
  for (const entry of entries) {
    const { verdict } = entry;
    if (!verdict) {
      prevOwn = null;
      continue;
    }
    counts[verdict.label]++;
    scores.push(moveScore(verdict.loss));
    // Stalemating a won position also misses the win, but the escape is the lesson to learn.
    const escape = escapeKind(entry.fen, entry.uci, entry.best, entry.own, entry.repeats);
    const missed = !escape && missedChance(prevOwn, entry);
    if (missed || verdict.label === 'Mistake' || verdict.label === 'Blunder') {
      const draw = missed || escape ? null : missedDraw(prevOwn, entry);
      let category = mistakeCategory(entry.fen, entry.own, entry.best, missed);
      let reason = missed ? chanceText(entry.fen, entry.best) : lossText(entry.fen, entry.own, entry.best, verdict.loss);
      if (escape) {
        category = 'Let them escape';
        reason = `It ${ESCAPE_TEXT[escape]}.`;
      } else if (draw) {
        category = 'Missed a draw';
        reason = `You missed ${san(entry.fen, entry.best.move)}: it ${SAVING_TEXT[draw]}.`;
      }
      moments.push({
        ply: entry.ply,
        move: `${entry.number}${entry.color === 'w' ? '.' : '...'} ${entry.san}`,
        label: verdict.label,
        missed,
        category,
        reason,
      });
    }
    prevOwn = entry.own;
  }
  const accuracy = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  return { counts, accuracy, moments, analysed: scores.length, total: entries.length };
}

export function topMistakes(games, count = 3) {
  const tally = new Map();
  for (const game of games) {
    for (const category of Array.isArray(game?.categories) ? game.categories : []) tally.set(category, (tally.get(category) ?? 0) + 1);
  }
  return [...tally]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([category, total]) => ({ category, count: total, lesson: CATEGORY_LESSONS[category] ?? CATEGORY_LESSONS.Other }));
}

// moments as reviewGame gives them. Sorting is stable, so on a tie the category that came first stays first.
export function gameLessons(moments, count = 3) {
  const groups = new Map();
  for (const m of moments) groups.set(m.category, [...(groups.get(m.category) ?? []), m.move]);
  return [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, count)
    .map(([category, moves]) => ({ category, moves, lesson: CATEGORY_LESSONS[category] ?? CATEGORY_LESSONS.Other }));
}

export const moveLabel = (move) => `${move.before.split(' ')[5]}${move.color === 'w' ? '.' : '...'} ${move.san}`;

export function bestText(fen, line, verb) {
  const parts = moveReasons(fen, line);
  return `${san(fen, line.move)} ${verb}${parts.length ? `: it ${sentence(parts)}` : ''}.`;
}

// One step of the guided review. move is the chess.js move; mine whether the player made it; book whether
// it is still in the opening table; analysis its verdict, best and own lines once analysed; moment the
// review's key moment there; reply the engine's best line for the player after their move; next the move
// that followed, as UCI.
export function walkStep({ move, mine, book, analysis, moment, reply, next }) {
  const title = `${mine ? 'Your' : 'Their'} move ${moveLabel(move)}`;
  const lines = mine ? [] : coachReport(move, 'over').lines.map((l) => l.text);
  const step = { label: null, tone: null, title, lines, better: null, retry: false };
  if (book) {
    const parts = mine && analysis ? moveReasons(move.before, analysis.own) : [];
    lines.push(`It is a known opening move.${parts.length ? ` It ${sentence(parts)}.` : ''}`);
    return { ...step, label: 'Book', tone: 'book' };
  }
  if (!analysis) return step;
  const { verdict, best, own } = analysis;
  const { label } = verdict;
  const fen = move.before;
  if (mine) {
    const better = label === 'Best' ? null : { fen, san: san(fen, best.move), line: best };
    if (moment) {
      lines.push(moment.reason);
      if (!['Missed a win', 'Missed a draw'].includes(moment.category)) lines.push(bestText(fen, best, 'was best'));
    } else {
      lines.push(verdict.text.replace(/^Your move \S+: \w+\.\s*/, ''));
      if (label !== 'Best') lines.push(`${capitalise(scoreGap(fen, own, best))}.`);
    }
    return { ...step, label: moment?.missed ? 'Missed win' : label, tone: label.toLowerCase(), lines: lines.filter(Boolean), better, retry: Boolean(moment) };
  }
  if (label === 'Mistake' || label === 'Blunder') {
    let gave = `it gave away about ${Math.max(1, Math.round(verdict.loss / 100))} points`;
    if (own.mate < 0 && !(best.mate < 0)) gave = 'it let you force checkmate';
    else if (best.mate > 0 && !(own.mate > 0)) gave = 'it let a forced checkmate slip away';
    lines.push(`Their ${label.toLowerCase()}: ${gave}.`);
    if (!reply) return { ...step, label, tone: label.toLowerCase() };
    lines.push(bestText(move.after, reply, next === reply.move ? 'was your best answer, and you found it' : 'was your best answer'));
    return { ...step, label, tone: label.toLowerCase(), better: { fen: move.after, san: san(move.after, reply.move), line: reply } };
  }
  if (label === 'Inaccuracy') lines.push(`A small slip: ${san(fen, best.move)} was better for them.`);
  return { ...step, label, tone: label.toLowerCase() };
}

// Success is any move within the coach's good margin of the best one, not only the best move itself.
export function judgeRetry(fen, uci, lines, own, repeats = false) {
  const verdict = verdictReport(fen, uci, lines, own, repeats);
  const ok = verdict.label === 'Best' || (verdict.label !== 'Blunder' && verdict.loss <= GOOD_MARGIN);
  const tried = san(fen, uci);
  if (ok) {
    const parts = moveReasons(fen, own);
    const why = parts.length ? `It ${sentence(parts)}.` : 'The engine rates it close to the best move.';
    const top = uci === lines[0].move ? `${tried} is the best move.` : `${tried} is a good move. The engine's top choice was ${san(fen, lines[0].move)}.`;
    return { ok, text: `Well found! ${top} ${why}` };
  }
  // As in the verdict, a smaller loss is not pinned on the reply, which may be a plain trade.
  const big = verdict.loss >= MISTAKE_LOSS;
  const escape = escapeKind(fen, uci, lines[0], own, repeats);
  const reason = escape ? `it ${ESCAPE_TEXT[escape]}` : big ? lossReason(fen, own)?.text : null;
  if (reason) return { ok, text: `${tried} does not work: ${reason}.` };
  const answer = big ? punishment(fen, own) : null;
  if (answer) return { ok, text: `${tried} does not work. ${answer}` };
  if (lines[0].mate > 0) return { ok, text: `${tried} is not it: there is a move that forces checkmate.` };
  const pawns = Math.max(1, Math.round(verdict.loss / 100));
  return { ok, text: `${tried} is not good enough: the engine rates it about ${pawns} ${pawns === 1 ? 'point' : 'points'} worse than the best move.` };
}

// After the first miss a question about the position; after the second the piece that should move.
// The question comes from what the best move does, so it never points at something that is not there.
export function retryHint(fen, best, misses) {
  const chess = new Chess(fen);
  const you = chess.turn();
  let move;
  try {
    move = new Chess(fen).move(fromUci(best.move));
  } catch {
    return null;
  }
  if (misses >= 2) return { text: `Try a move with ${yours({ type: move.piece, square: move.from })}. It is marked on the board.`, mark: move.from };
  if (chess.inCheck()) return { text: 'You are in check. Can you move the king, block the check, or take the checking piece? Which is best?' };
  const tags = moveReasons(fen, best).map((p) => p.tag);
  if (tags.includes('mate')) return { text: 'There is a way to force checkmate. Look at every check you can give.' };
  if (tags.includes('capture')) {
    const loose = hanging(chess, other(you)).find((t) => t.piece.square === capturedSquare(move));
    return { text: loose ? `Look at ${theirs(loose.piece)}. Is it really safe?` : 'Look at every capture you can make. Which one wins something?' };
  }
  if (tags.includes('safe') || tags.includes('protects')) {
    const threats = hanging(chess, you);
    const threat = threats.find((t) => t.piece.square === move.from) ?? threats[0];
    if (threat) return { text: `${capitalise(yours(threat.piece))} is in danger. How can you keep it?` };
  }
  if (tags.includes('check')) return { text: 'Is there a check that helps you?' };
  if (tags.includes('threat')) return { text: 'Can you attack one of their pieces with a safe move?' };
  if (tags.includes('castle') || tags.includes('develop')) return { text: 'Is your king safe, and which of your pieces is not in play yet?' };
  return { text: 'Look for checks, captures and threats, for both sides. Which move does the most?' };
}

function warningProblem(fen, own, best, loss) {
  const reason = lossReason(fen, own)?.text;
  if (reason?.startsWith('it ')) return reason.slice(3);
  if (reason?.startsWith('their ')) return `lets ${reason.replace(' takes ', ' take ').replace(', and you lose', ': you lose')}`;
  const after = reason?.match(/^after their reply (\S+) you lose (.+)$/);
  if (after) return `lets them play ${after[1]}: you lose ${after[2]}`;
  if (best.mate > 0) return 'lets a forced checkmate slip away';
  return `loses about ${Math.max(1, Math.round(loss / 100))} points`;
}

// The warning names what goes wrong but never the better move, so the player still has to find it.
// repeats is whether the move makes the third repetition.
export function blunderWarning(fen, uci, lines, own, repeats = false) {
  const best = lines?.[0];
  if (!best || !own) return null;
  const escape = escapeKind(fen, uci, best, own, repeats);
  if (escape) return `Careful: this move ${ESCAPE_TEXT[escape]}.`;
  if (best.move === uci) return null;
  const loss = Math.max(0, lineValue(best) - lineValue(own));
  const allowsMate = own.mate < 0 && !(best.mate < 0);
  if (verdictLabel(loss, allowsMate) !== 'Blunder') return null;
  return `Wait. This move ${warningProblem(fen, own, best, loss)}.`;
}
