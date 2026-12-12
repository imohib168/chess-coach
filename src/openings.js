const LONDON = 'White sets up the same calm shape against almost anything: d-pawn forward, bishop out early, then knight and e-pawn. It is easy to learn and solid.';

// Keyed by the start of the name as written in lichess-org/chess-openings (American spelling): a family,
// or a family and variation where the variation deserves its own note.
// Written without notation for beginners: a square is named only right after a piece.
export const OPENING_NOTES = {
  "King's Pawn Game": "White starts by moving the king's pawn two steps, which frees the queen and a bishop. The opening gets a more exact name as more moves are played.",
  "Queen's Pawn Game": "White starts by moving the queen's pawn two steps, where the queen already guards it. Many calm openings start this way.",
  'Italian Game': "White's bishop aims at the pawn next to Black's king, the weakest spot at the start. Both sides bring out pieces quickly.",
  'Italian Game: Giuoco Piano': "Both sides put a bishop where it aims at the pawn next to the other king. It is a calm, classical way to start.",
  'Italian Game: Two Knights Defense': "Black brings out the second knight and attacks White's centre pawn instead of guarding the weak spot. It gets sharp early.",
  'Italian Game: Two Knights Defense, Fried Liver Attack': "White gives up a knight next to Black's king to drag the king into the open. Black must defend very carefully.",
  'Italian Game: Evans Gambit': "White gives up a pawn on the queen's side to win time and build a big centre.",
  'Ruy Lopez': "White's bishop attacks the knight that guards Black's centre pawn. It is one of the oldest and most played openings.",
  'Scotch Game': "White pushes the queen's pawn two steps early to open the centre at once. The pieces come out fast.",
  'Four Knights Game': 'Both sides bring out both knights first. It is a calm, solid way to fight for the centre.',
  "Petrov's Defense": "Instead of guarding its centre pawn, Black attacks White's. It is solid and hard to beat.",
  "Petrov's Defense: Stafford Gambit": 'Black gives up a centre pawn to set quick traps. Against careful play the pawn is simply lost.',
  'Philidor Defense': "Black guards the king's pawn with the queen's pawn. It is solid but a little passive, so Black gets less space.",
  "King's Gambit": "White offers a pawn next to the king to pull Black's pawn away from the centre and attack fast. White's king can get exposed.",
  "King's Gambit Accepted": "Black takes the offered pawn. White hopes to use the open line and quick development to attack.",
  "King's Gambit Declined": "Black does not take the offered pawn and brings out pieces instead, keeping the game calmer.",
  'Vienna Game': "White brings out the queen's knight first and keeps the option to push a pawn next to the king later.",
  "Bishop's Opening": "White brings the bishop out at once, aiming at the pawn next to Black's king, and keeps the plan flexible.",
  'Ponziani Opening': "White moves a side pawn one step to support the queen's pawn and build a big pawn centre.",
  'Latvian Gambit': "Black offers a pawn next to the king on move two to get quick play. It is very risky for Black.",
  'Center Game': "White's queen takes back a pawn in the centre early. Black can chase the queen with a knight and gain time.",
  'Danish Gambit': 'White gives up one or two pawns to open lines and bring out the bishops fast. It is very sharp.',
  'Sicilian Defense': "Black answers with a pawn from the side of the board and fights for the centre from there. Both sides get chances.",
  'French Defense': "Black moves the king's pawn one step, then the queen's pawn two steps, to challenge the centre. It is solid, but one bishop can get stuck.",
  'Caro-Kann Defense': "Black moves the c-pawn one step, then the d-pawn two steps, to fight for the centre. It is very solid.",
  'Scandinavian Defense': "Black attacks White's centre pawn at once. If Black's queen takes back early, White can chase it while bringing out pieces.",
  'Pirc Defense': "Black lets White build a big centre, tucks a bishop next to the king and attacks the centre later.",
  'Modern Defense': "Black tucks a bishop next to the king first and lets White take the centre, planning to attack it later.",
  'Alekhine Defense': "Black's knight attacks White's centre pawn at once and invites White's pawns forward, hoping they become weak.",
  "Queen's Gambit": "White offers a side pawn to pull Black's centre pawn away. Black usually cannot keep the extra pawn safely.",
  "Queen's Gambit Accepted": 'Black takes the offered pawn, usually gives it back later and uses the time to bring out pieces.',
  "Queen's Gambit Declined": "Black keeps the centre pawn and supports it with another pawn. It is one of the most solid answers.",
  'Slav Defense': "Black guards the centre pawn with a side pawn, so the bishop can still come out.",
  'Semi-Slav Defense': 'Black supports the centre pawn with two other pawns. It is solid but can get very sharp.',
  'London System': LONDON,
  "Queen's Pawn Game: London System": LONDON,
  'Indian Defense: London System': LONDON,
  'Indian Defense': 'Black answers with a knight instead of a pawn and controls the centre from a distance. Many openings with "Indian" in the name start this way.',
  "King's Indian Defense": "Black lets White take the centre, tucks a bishop next to the king, castles, and strikes back later with a pawn.",
  'Nimzo-Indian Defense': "Black's bishop pins White's knight, so the knight cannot move without exposing the king.",
  "Queen's Indian Defense": "Black puts a bishop on the long diagonal to control the centre from the side.",
  'Grünfeld Defense': 'Black lets White build a big pawn centre, then attacks it with pieces and a side pawn.',
  'Dutch Defense': "Black answers with a pawn next to the king to control the centre. It weakens Black's own king a little.",
  'English Opening': "White starts with a side pawn and controls the centre from there. The games are often slow and about good squares.",
  'Réti Opening': "White brings out a knight and a side pawn and attacks the centre from a distance instead of filling it with pawns.",
  'Zukertort Opening': 'White starts with a knight, a flexible move that brings out a piece and watches the centre.',
  'Bird Opening': "White starts with a pawn next to the king to control the centre. It weakens White's king a little.",
  'Englund Gambit': "Black answers with the king's pawn two steps and offers it. It is risky for Black and has traps for both sides.",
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
