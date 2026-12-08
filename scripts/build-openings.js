// Builds public/openings.json from the lichess-org/chess-openings TSV files (a.tsv to e.tsv, CC0).
// Usage: node scripts/build-openings.js <folder with the TSV files>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { positionKey } from '../src/openings.js';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/build-openings.js <folder with a.tsv to e.tsv>');
  process.exit(1);
}

const entries = [];
for (const file of ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv']) {
  const [header, ...rows] = readFileSync(join(dir, file), 'utf8').split('\n');
  if (header.trim() !== 'eco\tname\tpgn') throw new Error(`${file}: unexpected header ${header}`);
  for (const row of rows) {
    if (!row.trim()) continue;
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    entries.push({ eco, name, plies: chess.history().length, key: positionKey(chess.fen()) });
  }
}

// Several lines can reach the same position. The one with the fewest moves is the most general name;
// a tie keeps the first in file order (a.tsv to e.tsv, top to bottom), so a rebuild gives the same file.
const table = {};
const plies = {};
for (const { eco, name, plies: n, key } of entries) {
  if (key in table && plies[key] <= n) continue;
  table[key] = { eco, name };
  plies[key] = n;
}

const out = new URL('../public/openings.json', import.meta.url);
writeFileSync(out, JSON.stringify(table));
console.log(`${entries.length} lines, ${Object.keys(table).length} positions written to public/openings.json`);
