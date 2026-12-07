import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'node_modules', 'chessground', 'assets', 'chessground.cburnett.css'), 'utf8');
const dest = join(root, 'src', 'pieces');
const TYPES = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
const pattern = /piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('data:image\/svg\+xml;base64,([^']+)'\)/g;

mkdirSync(dest, { recursive: true });
let count = 0;
for (const [, type, color, data] of css.matchAll(pattern)) {
  // The source SVGs have a fixed 45px size and no viewBox, so they would not scale with the board.
  const svg = Buffer.from(data, 'base64').toString('utf8').replace('width="45" height="45"', 'viewBox="0 0 45 45"');
  writeFileSync(join(dest, `${color[0]}${TYPES[type]}.svg`), svg);
  count++;
}
if (count !== 12) throw new Error(`Expected 12 pieces, found ${count}`);
console.log('Copied cburnett pieces to src/pieces');
