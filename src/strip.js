import { Chess } from 'chess.js';
import { NAMES } from './coach.js';

// Chip names for the coach's option labels, short enough for five chips in a phone's width.
export const SHORT_LABELS = { Best: 'Best', Good: 'Good', 'Also fine': 'Fine', 'Tempting mistake': 'Trap' };

// A sentence ends at . ! or ? followed by a space, so "(Nf3)." ends one but "+1.5" does not.
export function firstSentence(text) {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0] : text;
}

// A question that would not fit in two lines on a phone keeps its first sentence, which names the problem.
export function shortQuestion(text, max = 90) {
  return text.length <= max ? text : firstSentence(text);
}

// The phone strip names moves in words, so a move's notation in brackets at the end of a sentence goes.
export function dropNotation(text) {
  return text.replace(/ \([^()]*\)(?=[.!?]?$)/, '');
}

// The answer state's one line after "Their move:": the move in words and, if asked, the problem the options answer.
export function theirMoveLine(fen, uci, question = null) {
  const move = `${moveWords(fen, uci) ?? uci}.`;
  return question ? `${move} ${shortQuestion(question)}` : move;
}

// A move in words for beginners, such as "knight to c3" or "pawn takes d5"; null if it is not legal.
export function moveWords(fen, uci) {
  let move;
  try {
    move = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  if (move.flags.includes('k')) return 'castle kingside';
  if (move.flags.includes('q')) return 'castle queenside';
  const promotion = move.promotion ? ` and make a ${NAMES[move.promotion]}` : '';
  return `${NAMES[move.piece]} ${move.captured ? 'takes' : 'to'} ${move.to}${promotion}`;
}
