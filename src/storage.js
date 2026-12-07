const PREFIX = 'chess-coach.';
const GAMES_KEY = `${PREFIX}games`;
export const MAX_GAMES = 200;

// Every access is guarded: a blocked or full storage must never break the app.
function store(storage) {
  return storage ?? globalThis.localStorage;
}

export function readSetting(name, storage) {
  try {
    return store(storage).getItem(PREFIX + name);
  } catch {
    return null;
  }
}

export function writeSetting(name, value, storage) {
  try {
    store(storage).setItem(PREFIX + name, value);
  } catch {
    // Settings then last only for this visit.
  }
}

export function loadGames(storage) {
  try {
    const games = JSON.parse(store(storage).getItem(GAMES_KEY) ?? '[]');
    return Array.isArray(games) ? games : [];
  } catch {
    return [];
  }
}

function writeGames(games, storage) {
  try {
    store(storage).setItem(GAMES_KEY, JSON.stringify(games));
    return true;
  } catch {
    return false;
  }
}

// Replaces a game with the same id, keeps the newest first and drops the oldest beyond MAX_GAMES.
export function saveGame(game, storage) {
  const games = [game, ...loadGames(storage).filter((g) => g.id !== game.id)].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, MAX_GAMES);
  return writeGames(games, storage);
}

// Changes only a game that is still saved, so a game deleted while it was being reviewed stays deleted.
export function updateGame(id, changes, storage) {
  const games = loadGames(storage);
  const index = games.findIndex((g) => g.id === id);
  if (index < 0) return false;
  games[index] = { ...games[index], ...changes };
  return writeGames(games, storage);
}

export function deleteGame(id, storage) {
  return writeGames(
    loadGames(storage).filter((g) => g.id !== id),
    storage,
  );
}
