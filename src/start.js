import { Chess } from 'chess.js';
import { levelById } from './bot.js';

// Invented characters, one per level in bot.js. Avatars are drawn on a 48 by 48 grid.
export const BOT_PERSONAS = {
  400: {
    name: 'Pip',
    style: 'Still learning, often leaves pieces hanging.',
    avatar:
      '<circle cx="24" cy="28" r="14" fill="#7dd3a0"/><path d="M24 14c0-5 3-8 8-8-1 5-4 8-8 8z" fill="#3fae6e"/><path d="M24 14V9" stroke="#3fae6e" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="27" r="2.2" fill="#0f172a"/><circle cx="29" cy="27" r="2.2" fill="#0f172a"/><path d="M20 33q4 3 8 0" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>',
  },
  600: {
    name: 'Bram',
    style: 'Knows the basics, misses tactics.',
    avatar:
      '<rect x="10" y="12" width="28" height="28" rx="5" fill="#c99a6a"/><rect x="10" y="8" width="28" height="8" rx="3" fill="#8a6342"/><rect x="16" y="23" width="5" height="4" rx="1" fill="#0f172a"/><rect x="27" y="23" width="5" height="4" rx="1" fill="#0f172a"/><path d="M15 20h7M26 20h7" stroke="#5b3f26" stroke-width="2" stroke-linecap="round"/><path d="M19 33h10" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>',
  },
  800: {
    name: 'Juno',
    style: 'Solid, punishes free pieces.',
    avatar:
      '<path d="M24 6l15 8.5v19L24 42 9 33.5v-19z" fill="#a78bfa"/><circle cx="18.5" cy="23" r="3.5" fill="#f8fafc"/><circle cx="29.5" cy="23" r="3.5" fill="#f8fafc"/><circle cx="18.5" cy="23.5" r="1.8" fill="#0f172a"/><circle cx="29.5" cy="23.5" r="1.8" fill="#0f172a"/><path d="M19 31q5 4 10 0" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>',
  },
  1000: {
    name: 'Odile',
    style: 'Sees two-move tactics.',
    avatar:
      '<path d="M24 5l19 19-19 19L5 24z" fill="#f08aa6"/><circle cx="18" cy="23" r="2.2" fill="#0f172a"/><circle cx="30" cy="23" r="4.5" fill="none" stroke="#fde68a" stroke-width="2"/><circle cx="30" cy="23" r="2.2" fill="#0f172a"/><path d="M34 27l3 7" stroke="#fde68a" stroke-width="1.5" stroke-linecap="round"/><path d="M20 31h8" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>',
  },
  1200: {
    name: 'Kestrel',
    style: 'Sharp and patient.',
    avatar:
      '<path d="M8 12l16 4 16-4-4 22-12 8-12-8z" fill="#38bdf8"/><path d="M20 29l4 6 4-6z" fill="#f5b544"/><path d="M14 21l7 3M34 21l-7 3" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/><circle cx="18" cy="25" r="1.8" fill="#0f172a"/><circle cx="30" cy="25" r="1.8" fill="#0f172a"/>',
  },
  full: {
    name: 'The Engine',
    style: 'No mercy.',
    avatar:
      '<path d="M17 6h14l10 10v16L31 42H17L7 32V16z" fill="#475569"/><path d="M17 6h14l10 10v16L31 42H17L7 32V16z" fill="none" stroke="#94a3b8" stroke-width="1.5"/><rect x="12" y="20" width="24" height="7" rx="3.5" fill="#0f172a"/><rect x="15" y="22" width="18" height="3" rx="1.5" fill="#f5b544"/><path d="M18 34h12" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="12" r="2" fill="#f5b544"/>',
  },
};

// The New game card for playing both sides; its value takes the place of a level id.
export const SELF_PLAY = 'self';
export const SELF_PERSONA = {
  name: 'Yourself',
  label: 'Self-play',
  style: 'Move both sides. The coach still coaches your colour.',
  avatar:
    '<g fill="#64748b" stroke="#94a3b8" stroke-width="1.2"><circle cx="31" cy="14" r="6"/><path d="M27 21h8l3 12H24z"/><rect x="21" y="33" width="20" height="8" rx="3"/></g><g fill="#f1f5f9" stroke="#0f172a" stroke-width="1.5"><circle cx="17" cy="14" r="6"/><path d="M13 21h8l3 12H10z"/><rect x="7" y="33" width="20" height="8" rx="3"/></g>',
};

export function botPersona(levelId) {
  const level = levelById(levelId);
  return { ...BOT_PERSONAS[level.id], level: level.id, label: level.label, title: `${BOT_PERSONAS[level.id].name} (${level.label})` };
}

const COLOR_TEXT = { w: 'Play as White', b: 'Play as Black', random: 'Play a random colour' };
const SELF_COLOR_TEXT = { w: 'Play both sides as White', b: 'Play both sides as Black', random: 'Play both sides, random colour' };

export function startButtonText(color, levelId) {
  if (levelId === SELF_PLAY) return SELF_COLOR_TEXT[color] ?? SELF_COLOR_TEXT.w;
  return `${COLOR_TEXT[color] ?? COLOR_TEXT.w} vs ${botPersona(levelId).title}`;
}

// Morphy vs Duke of Brunswick and Count Isouard, Paris 1858 (public domain).
export const OPERA_GAME = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');

// One frame per ply, starting with the initial position, in the shape board.update takes.
export function gameFrames(moves) {
  const chess = new Chess();
  const frame = (move) => ({
    board: chess.board(),
    lastMove: move ? { from: move.from, to: move.to } : null,
    check: chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null,
  });
  return [frame(null), ...moves.map((san) => frame(chess.move(san)))];
}
