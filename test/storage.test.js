import { describe, expect, it } from 'vitest';
import { MAX_GAMES, deleteGame, loadGames, readSetting, saveGame, updateGame, writeSetting } from '../src/storage.js';

function fakeStorage() {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

const blocked = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('full');
  },
};

const game = (n) => ({ id: `g${n}`, date: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(), result: '1-0' });

describe('saved games', () => {
  it('saves newest first and replaces a game with the same id', () => {
    const storage = fakeStorage();
    saveGame(game(1), storage);
    saveGame(game(2), storage);
    saveGame({ ...game(1), accuracy: 80 }, storage);
    expect(loadGames(storage).map((g) => g.id)).toEqual(['g2', 'g1']);
    expect(loadGames(storage)[1].accuracy).toBe(80);
    expect([...storage.data.keys()]).toEqual(['chess-coach.games']);
  });

  it(`keeps only the newest ${MAX_GAMES} games`, () => {
    const storage = fakeStorage();
    for (let n = 0; n < MAX_GAMES + 5; n++) saveGame(game(n), storage);
    const games = loadGames(storage);
    expect(games).toHaveLength(MAX_GAMES);
    expect(games[0].id).toBe(`g${MAX_GAMES + 4}`);
    expect(games.at(-1).id).toBe('g5');
  });

  it('updates a saved game by id and keeps its place', () => {
    const storage = fakeStorage();
    saveGame({ ...game(1), accuracy: null, categories: [] }, storage);
    saveGame(game(2), storage);
    expect(updateGame('g1', { accuracy: 72, categories: ['Bad trade'] }, storage)).toBe(true);
    expect(updateGame('g1', { accuracy: 72, categories: ['Bad trade'] }, storage)).toBe(true);
    const games = loadGames(storage);
    expect(games.map((g) => g.id)).toEqual(['g2', 'g1']);
    expect(games[1]).toEqual({ ...game(1), accuracy: 72, categories: ['Bad trade'] });
  });

  it('does not bring back a deleted game when updating it', () => {
    const storage = fakeStorage();
    saveGame(game(1), storage);
    deleteGame('g1', storage);
    expect(updateGame('g1', { accuracy: 72 }, storage)).toBe(false);
    expect(loadGames(storage)).toEqual([]);
  });

  it('deletes a game', () => {
    const storage = fakeStorage();
    saveGame(game(1), storage);
    saveGame(game(2), storage);
    deleteGame('g1', storage);
    expect(loadGames(storage).map((g) => g.id)).toEqual(['g2']);
  });

  it('treats broken data as no games', () => {
    const storage = fakeStorage();
    storage.setItem('chess-coach.games', '{not json');
    expect(loadGames(storage)).toEqual([]);
    storage.setItem('chess-coach.games', '{"id":1}');
    expect(loadGames(storage)).toEqual([]);
  });

  it('never throws when storage is blocked or full', () => {
    expect(loadGames(blocked)).toEqual([]);
    expect(saveGame(game(1), blocked)).toBe(false);
    expect(deleteGame('g1', blocked)).toBe(false);
    expect(updateGame('g1', { accuracy: 1 }, blocked)).toBe(false);
  });
});

describe('settings', () => {
  it('reads and writes with the chess-coach prefix', () => {
    const storage = fakeStorage();
    writeSetting('warning', 'off', storage);
    expect(storage.getItem('chess-coach.warning')).toBe('off');
    expect(readSetting('warning', storage)).toBe('off');
    expect(readSetting('missing', storage)).toBeNull();
  });

  it('falls back quietly when storage is blocked', () => {
    expect(readSetting('sound', blocked)).toBeNull();
    expect(() => writeSetting('sound', 'off', blocked)).not.toThrow();
  });
});
