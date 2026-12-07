import { MATE_VALUE } from './bot.js';

// The lichess winning-chances curve: +1 pawn fills about 59% of the bar, +5 about 86%.
const CURVE = 0.00368208;
// A score short of mate never fills the bar completely, so a full bar always means mate.
const MAX_SHARE = 0.95;
const EVEN_CP = 30;

function sideText(color) {
  return color === 'w' ? 'White' : 'Black';
}

// value is White's engine score as lineValue gives it, so a mate is encoded near MATE_VALUE.
// Returns White's share of the bar (0 to 1), a short label and a sentence for screen readers.
export function evalDisplay(value) {
  if (value == null || Number.isNaN(value)) return null;
  const leader = value >= 0 ? 'w' : 'b';
  const distance = MATE_VALUE - Math.abs(value);
  if (distance <= 1000) {
    const share = leader === 'w' ? 1 : 0;
    if (distance === 0) return { share, label: '#', leader, text: `Checkmate. ${sideText(leader)} wins.` };
    return { share, label: `M${distance}`, leader, text: `${sideText(leader)} mates in ${distance}.` };
  }
  const raw = 1 / (1 + Math.exp(-CURVE * value));
  const share = Math.min(MAX_SHARE, Math.max(1 - MAX_SHARE, raw));
  const pawns = Math.round(value / 10) / 10;
  const full = pawns === 0 ? '0.0' : `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
  // The bar is 22px wide, so from 10 pawns up the decimal is dropped to keep the label inside it.
  const label = Math.abs(pawns) < 10 ? full : `${pawns > 0 ? '+' : '-'}${Math.round(Math.abs(pawns))}`;
  const text = Math.abs(value) < EVEN_CP ? `${full}, about equal.` : `${full}, ${sideText(leader)} is better.`;
  return { share, label, leader, text };
}
