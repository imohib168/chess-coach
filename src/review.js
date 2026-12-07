import { Chess } from 'chess.js';
import { lineValue } from './bot.js';
import { attackedPieces, capitalise, capturedSquare, isFork } from './coach.js';
import { ESCAPE_TEXT, LOSING_CP, SAVING_TEXT, drawKind, escapeKind, wasLosing } from './draws.js';
import { fromUci } from './game.js';
import { LESSONS, MISTAKE_LOSS, hanging, lossReason, moveReasons, playOut, verdictLabel } from './reasoning.js';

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
