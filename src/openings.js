const LONDON = 'White sets up d4, Bf4, e3 and Nf3 against almost anything. It is easy to learn and solid.';

// Keyed by the start of the name as written in lichess-org/chess-openings (American spelling): a family,
// or a family and variation where the variation deserves its own note.
export const OPENING_NOTES = {
  "King's Pawn Game": 'White opens with the e-pawn, which frees the queen and a bishop. The opening gets a more exact name as more moves are played.',
  "Queen's Pawn Game": 'White opens with the d-pawn, which is already defended by the queen. Many calm openings start this way.',
  'Italian Game': "White's bishop goes to c4 and aims at f7, the weak square next to Black's king. Both sides develop quickly and fight for the centre.",
  'Italian Game: Giuoco Piano': 'Both bishops go to c4 and c5, aiming at the weak squares f7 and f2. It is a calm, classical way to develop.',
  'Italian Game: Two Knights Defense': "Black brings out the second knight and attacks White's e4 pawn instead of guarding f7. It leads to sharp play early.",
  'Italian Game: Two Knights Defense, Fried Liver Attack': "White sacrifices a knight on f7 to drag Black's king into the open. Black must defend very carefully.",
  'Italian Game: Evans Gambit': 'White gives up the b-pawn to win time and build a big centre with c3 and d4.',
  'Ruy Lopez': "White's bishop goes to b5 and puts pressure on the knight that guards the e5 pawn. It is one of the oldest and most played openings.",
  'Scotch Game': 'White pushes d4 early to open the centre at once. The pieces come out fast and the position opens up.',
  'Four Knights Game': 'Both sides bring out both knights first. It is a calm, solid way to fight for the centre.',
  "Petrov's Defense": "Instead of guarding e5, Black attacks White's e4 pawn. It is solid and hard to beat.",
  "Petrov's Defense: Stafford Gambit": 'Black gives up the e5 pawn to set quick traps. Against careful play the pawn is simply lost.',
  'Philidor Defense': 'Black guards e5 with the d-pawn. It is solid but a little passive, so Black gets less space.',
  "King's Gambit": "White offers the f-pawn to pull Black's e-pawn away from the centre and attack quickly. It is sharp, and White's king can get exposed.",
  "King's Gambit Accepted": "Black takes White's f-pawn. White hopes to use the open f-file and quick development to attack.",
  "King's Gambit Declined": "Black does not take White's f-pawn and develops instead, keeping the game calmer.",
  'Vienna Game': "White's queen knight comes out before the king knight, keeping the option to push f4 later.",
  "Bishop's Opening": 'White develops the bishop to c4 straight away, aiming at f7, and keeps the plan flexible.',
  'Ponziani Opening': 'White plays c3 to prepare d4 and build a big pawn centre.',
  'Latvian Gambit': 'Black plays f5 on move two and offers a pawn for quick play. It is very risky for Black.',
  'Center Game': 'White takes back on d4 with the queen early. Black can chase the queen with a knight and gain time.',
  'Danish Gambit': 'White gives up one or two pawns to open lines and develop the bishops fast. It is very sharp.',
  'Sicilian Defense': 'Black answers e4 with c5 and fights for the centre from the side. The games are unbalanced, with chances for both sides.',
  'French Defense': "Black plays e6 and then d5 to challenge White's centre. It is solid, but Black's light-squared bishop can get stuck behind the pawns.",
  'Caro-Kann Defense': "Black plays c6 and then d5 to challenge the centre. It is very solid and keeps Black's light-squared bishop free.",
  'Scandinavian Defense': "Black hits White's e4 pawn at once with d5. If Black's queen takes back early, White can chase it while developing.",
  'Pirc Defense': 'Black lets White build a big centre, puts the bishop on g7 and attacks the centre later.',
  'Modern Defense': 'Black puts the bishop on g7 first and lets White take the centre, planning to attack it later.',
  'Alekhine Defense': "Black's knight attacks e4 at once and invites White's pawns forward, hoping they become weak.",
  "Queen's Gambit": "White offers the c-pawn to pull Black's d-pawn away from the centre. Black usually cannot keep the extra pawn safely.",
  "Queen's Gambit Accepted": 'Black takes the c4 pawn, usually gives it back later and uses the time to develop.',
  "Queen's Gambit Declined": 'Black keeps the pawn on d5 and supports it with e6. It is one of the most solid answers.',
  'Slav Defense': 'Black guards d5 with the c-pawn, so the light-squared bishop can still come out.',
  'Semi-Slav Defense': 'Black supports d5 with both c6 and e6. It is solid but can get very sharp.',
  'London System': LONDON,
  "Queen's Pawn Game: London System": LONDON,
  'Indian Defense: London System': LONDON,
  'Indian Defense': 'Black answers d4 with Nf6 and controls e4 with a piece instead of a pawn. Many openings with "Indian" in the name start this way.',
  "King's Indian Defense": 'Black lets White take the centre, puts the bishop on g7, castles, and strikes back later with e5 or c5.',
  'Nimzo-Indian Defense': "Black pins White's knight on c3 with the bishop on b4 to fight for the e4 square.",
  "Queen's Indian Defense": 'Black puts the bishop on b7 to control the long diagonal and the e4 square.',
  'Grünfeld Defense': 'Black lets White build a big pawn centre, then attacks it with pieces and the c5 push.',
  'Dutch Defense': "Black answers d4 with f5 to control e4 and aim at White's king side. It weakens Black's own king a little.",
  'English Opening': 'White starts with c4 and controls d5 from the side. The games are often slow and about good squares rather than quick attacks.',
  'Réti Opening': 'White starts with Nf3 and c4 and attacks the centre from a distance instead of filling it with pawns.',
  'Zukertort Opening': 'White starts with Nf3, a flexible move that brings out a piece and watches the centre.',
  'Bird Opening': "White starts with f4 to control e5. It weakens the squares around White's king a little.",
  'Englund Gambit': 'Black answers d4 with e5 and offers a pawn. It is risky for Black and has traps for both sides.',
};

export function positionKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function openingAt(table, fen) {
  return table?.[positionKey(fen)] ?? null;
}

// The deepest named position counts, so an opening reached by a different move order still gets its name.
export function openingOf(table, fens) {
  for (let i = fens.length - 1; i >= 0; i--) {
    const found = openingAt(table, fens[i]);
    if (found) return found;
  }
  return null;
}

// fens are the positions after each ply. The last one in the table ends the book moves: the table
// holds only named positions, so a known line can pass through unnamed ones before it.
export function bookPlies(table, fens) {
  for (let i = fens.length - 1; i >= 0; i--) {
    if (openingAt(table, fens[i])) return i + 1;
  }
  return 0;
}

// The longest key the name starts with wins, so "Italian Game: Evans Gambit, Mayet Defense" gets the Evans Gambit note.
export function openingNote(name) {
  const text = String(name ?? '');
  let found = null;
  for (const key of Object.keys(OPENING_NOTES)) {
    if (text.startsWith(key) && /^($|[:,])/.test(text.slice(key.length)) && key.length > (found?.length ?? 0)) found = key;
  }
  return found ? OPENING_NOTES[found] : null;
}

let table = null;
let loading = null;

// Fetched once; a failed load leaves the app without names rather than breaking it.
export function loadOpenings(url = `${import.meta.env.BASE_URL}openings.json`) {
  loading ??= fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((data) => (table = data));
  return loading;
}

export const openingTable = () => table;
