import { Chess } from 'chess.js';

const RESULTS = ['1-0', '0-1', '1/2-1/2'];

export function parsePgn(text) {
  if (!text.trim()) return { error: 'Paste a game in PGN format first.' };
  const chess = new Chess();
  try {
    chess.loadPgn(text);
  } catch (e) {
    // chess.js reports parser errors in grammar terms; only its invalid-move message reads well.
    const message = String(e?.message ?? '');
    return { error: message.startsWith('Invalid move') ? `This PGN has an illegal move: ${message.split(': ').at(-1)}.` : 'This is not a valid PGN. Check that the whole game was copied.' };
  }
  if (!chess.history().length) return { error: 'This PGN has no moves.' };
  return { chess, headers: chess.getHeaders() };
}

// Tags such as "?" mean unknown, so the colour name is used instead.
export function playerNames(headers) {
  const name = (tag, fallback) => (headers?.[tag] && headers[tag] !== '?' ? headers[tag] : fallback);
  return { w: name('White', 'White'), b: name('Black', 'Black') };
}

export function gameResult(chess, headers = {}) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  if (chess.isDraw()) return '1/2-1/2';
  return RESULTS.includes(headers.Result) ? headers.Result : '*';
}

// Full moves, so a game that ends on White's move still counts that move.
export function pgnSummary(chess, headers, opening) {
  const moves = Math.ceil(chess.history().length / 2);
  const result = gameResult(chess, headers);
  return [`${moves} ${moves === 1 ? 'move' : 'moves'}`, result === '*' ? null : result, opening].filter(Boolean).join(' \u00b7 ');
}

export function resultFor(result, color) {
  if (result === '1/2-1/2') return 'Draw';
  if (result === '1-0') return color === 'w' ? 'Won' : 'Lost';
  if (result === '0-1') return color === 'b' ? 'Won' : 'Lost';
  return 'Unfinished';
}

export function gamePgn(chess, headers) {
  const copy = new Chess();
  copy.loadPgn(chess.pgn());
  for (const [key, value] of Object.entries(headers)) copy.setHeader(key, value);
  return copy.pgn();
}
