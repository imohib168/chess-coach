import { Chess } from 'chess.js';
import { lineValue } from './bot.js';
import { PIECE_VALUES, other } from './coach.js';
import { fromUci } from './game.js';
import { materialBalance } from './material.js';

export const MIN_DRAW_MOVES = 30;
export const DRAW_ACCEPT_CP = 50;
export const BOT_OFFER_MOVES = 40;
export const BOT_OFFER_CP = 30;
export const BOT_OFFER_PLIES = 6;
export const BOT_OFFER_GAP = 15;
export const LOW_MATERIAL = 8;
export const FIFTY_NOTE_MOVES = 20;
export const DRAWN_CP = 30;
export const DRAWN_PLIES = 4;
export const LOSING_CP = 300;
export const LOSING_MATERIAL = 3;
// How close to 0 a line's score must be before a perpetual, stalemate or repetition in its PV counts as a draw.
export const NEAR_ZERO = 50;
const MAX_PV = 16;
// lineValue scores a forced mate near 100000, far beyond any material count.
const MATE_SCORE = 10000;

export const SAVING_TEXT = {
  perpetual: 'starts a perpetual check (checking forever): the game ends in a draw',
  stalemate: 'leads to stalemate (a player with no legal moves who is not in check): the game ends in a draw',
  repetition: 'repeats the position: the third time it appears, the game ends in a draw',
};

export const ESCAPE_TEXT = {
  stalemate: 'leaves them no legal moves. That is stalemate, and the game is a draw',
  threefold: 'repeats the position for the third time. That is a draw by repetition',
  perpetual: 'lets them give perpetual check (checking forever), and the game is a draw',
  repetition: 'lets them repeat the position, and the game is a draw',
};

export const movesPlayed = (fen) => Number(fen.split(' ')[5]) - 1;
const positionKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

function material(fen) {
  const sides = { w: { points: 0, p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { points: 0, p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const piece of new Chess(fen).board().flat()) {
    if (!piece || piece.type === 'k') continue;
    sides[piece.color][piece.type]++;
    sides[piece.color].points += PIECE_VALUES[piece.type];
  }
  return sides;
}

const level = (scores, plies, window) => scores.length >= plies && scores.slice(-plies).every((s) => typeof s === 'number' && Math.abs(s) <= window);

function scoreText(value) {
  return Math.abs(value) >= MATE_SCORE ? 'it sees a forced checkmate' : `+${(Math.abs(value) / 100).toFixed(1)}`;
}

// botValue is the engine's score of the position for the bot (lineValue), or null when there is none.
export function drawOfferReply(fen, botValue) {
  if (botValue == null) return { accepted: false, reason: 'Declined: the bot could not judge the position.' };
  if (botValue < -DRAW_ACCEPT_CP) {
    return { accepted: true, reason: `Accepted: the bot thinks you are better here (${scoreText(botValue)} for you). When you are winning, play on instead of offering a draw.` };
  }
  if (movesPlayed(fen) < MIN_DRAW_MOVES) return { accepted: false, reason: 'Declined: too early to agree a draw.' };
  if (Math.abs(botValue) <= DRAW_ACCEPT_CP) return { accepted: true, reason: 'Accepted: the position is level.' };
  return { accepted: false, reason: `Declined: the bot thinks it is better here (${scoreText(botValue)}).` };
}

// scores are White's engine scores of the latest positions, oldest first; lastOffer is movesPlayed at the bot's last offer.
export function botOffersDraw(fen, scores, lastOffer = null) {
  const played = movesPlayed(fen);
  if (played < BOT_OFFER_MOVES || (lastOffer != null && played - lastOffer < BOT_OFFER_GAP)) return false;
  const { w, b } = material(fen);
  if (w.q || b.q || w.points !== b.points || w.points > LOW_MATERIAL) return false;
  return level(scores, BOT_OFFER_PLIES, BOT_OFFER_CP);
}

export function fiftyMovesLeft(fen) {
  return Math.ceil((100 - Number(fen.split(' ')[4])) / 2);
}

const moves = (n) => `${n} move${n === 1 ? '' : 's'}`;

export function fiftyMoveNote(fen) {
  const left = fiftyMovesLeft(fen);
  if (left <= 0 || left >= FIFTY_NOTE_MOVES) return null;
  return `Draw by the 50-move rule in ${moves(left)} (no capture or pawn move yet).`;
}

// scores as for botOffersDraw, ending with the position itself. A lone minor piece or less per side
// cannot be won with correct play, so the current score is enough; other low material needs DRAWN_PLIES.
export function isDrawnPosition(fen, scores) {
  const { w, b } = material(fen);
  if (w.p || b.p) return false;
  const current = scores.at(-1);
  if (typeof current !== 'number' || Math.abs(current) > DRAWN_CP) return false;
  if ([w, b].every((s) => s.points === 3 * (s.n + s.b) && s.n + s.b <= 1)) return true;
  return !w.q && !b.q && w.points <= LOW_MATERIAL && b.points <= LOW_MATERIAL && level(scores, DRAWN_PLIES, DRAWN_CP);
}

export function drawnText(fen) {
  return `This is a draw with correct play. You can offer a draw, repeat moves, or wait for the 50-move rule (${moves(fiftyMovesLeft(fen))} left).`;
}

// checker is the side whose moves must be (mostly) checks for a perpetual.
export function lineDraw(fen, pv, checker) {
  const chess = new Chess(fen);
  const seen = new Set([positionKey(fen)]);
  let own = 0;
  let checks = 0;
  let repeated = false;
  for (const uci of (pv ?? []).slice(0, MAX_PV)) {
    let move;
    try {
      move = chess.move(fromUci(uci));
    } catch {
      break;
    }
    if (chess.isStalemate()) return 'stalemate';
    if (move.color === checker) {
      own++;
      if (chess.inCheck()) checks++;
    }
    const key = positionKey(chess.fen());
    if (seen.has(key)) repeated = true;
    seen.add(key);
  }
  if (checks >= 2 && checks * 3 >= own * 2) return 'perpetual';
  return repeated ? 'repetition' : null;
}

// A drawing idea only counts when the engine itself scores the line as level.
export function drawKind(fen, line, checker) {
  if (!line || line.mate != null || Math.abs(lineValue(line)) > NEAR_ZERO) return null;
  return lineDraw(fen, line.pv, checker);
}

// before is the engine's score for the player before the bot's last move, when known.
export function wasLosing(fen, before = null) {
  const chess = new Chess(fen);
  const lead = (chess.turn() === 'w' ? 1 : -1) * materialBalance(chess.board());
  return (before != null && before <= -LOSING_CP) || lead <= -LOSING_MATERIAL;
}

export function stalemates(fen, uci) {
  const chess = new Chess(fen);
  try {
    chess.move(fromUci(uci));
  } catch {
    return false;
  }
  return chess.isStalemate();
}

// fens are the game's positions so far, the one before the move last.
export function makesThreefold(fens, fenAfter) {
  const key = positionKey(fenAfter);
  return fens.filter((f) => positionKey(f) === key).length >= 2;
}

// What lets a winning player's opponent escape with a draw; best and own are the player's lines at fen.
export function escapeKind(fen, uci, best, own, repeats = false) {
  if (!best || lineValue(best) < LOSING_CP || own?.mate > 0) return null;
  if (stalemates(fen, uci)) return 'stalemate';
  if (repeats) return 'threefold';
  if (!own || own.mate != null || Math.abs(lineValue(own)) > NEAR_ZERO) return null;
  const kind = lineDraw(fen, own.pv, other(new Chess(fen).turn()));
  return kind === 'perpetual' || kind === 'repetition' ? kind : null;
}
