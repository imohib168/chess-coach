import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { closeChanges, dateGroup, finishedGames, gameStatus, isSelfPlay, levelIdOf, liveRecord, moveNumber, opponentName, resignChanges, resignedResult, restoreGame, resumableGame, statGames } from '../src/records.js';
import { progressStats } from '../src/stats.js';
import { parsePgn } from '../src/pgn.js';

const played = (moves) => {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return chess;
};

// The shape saveCurrentGame wrote before level ids and persona names were stored.
const oldRecord = (n, extra = {}) => ({
  id: `old${n}`,
  date: new Date(Date.UTC(2026, 10, n, 12)).toISOString(),
  source: '~400',
  opponent: 'Bot (~400)',
  color: 'w',
  result: '*',
  pgn: '[Event "?"]\n[Site "?"]\n[Date "2026.11.01"]\n[Round "?"]\n[White "You"]\n[Black "Bot (~400)"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *',
  opening: null,
  counts: null,
  accuracy: null,
  categories: [],
  ...extra,
});

const imported = (n) => ({ ...oldRecord(n), id: `imp${n}`, source: 'Imported', opponent: 'Magnus' });

describe('levelIdOf', () => {
  it('reads the stored level id', () => {
    expect(levelIdOf({ level: '1000', source: '~400' })).toBe('1000');
  });

  it('maps old records by their level label', () => {
    expect(levelIdOf(oldRecord(1))).toBe('400');
    expect(levelIdOf(oldRecord(1, { source: 'Full strength', opponent: 'Bot (Full strength)' }))).toBe('full');
    expect(levelIdOf({ opponent: 'Bot (~1200)' })).toBe('1200');
    expect(levelIdOf({ opponent: 'Juno' })).toBe('800');
  });

  it('falls back when nothing names a level', () => {
    expect(levelIdOf({ opponent: 'Someone' }, '600')).toBe('600');
    expect(levelIdOf({ level: 'bogus' })).toBeNull();
  });
});

describe('resumableGame', () => {
  it('is only the newest unfinished game against the bot among old records', () => {
    const games = [imported(9), oldRecord(5), oldRecord(4), oldRecord(3)];
    expect(resumableGame(games).id).toBe('old5');
  });

  it('is none when the newest game against the bot is finished, so older unfinished ones stay history', () => {
    const games = [oldRecord(6, { result: '1-0' }), oldRecord(5), oldRecord(4)];
    expect(resumableGame(games)).toBeNull();
    expect(gameStatus(games[1], resumableGame(games))).toBe('Unfinished');
  });

  it('skips a record whose PGN does not load or whose game is already over', () => {
    expect(resumableGame([oldRecord(1, { pgn: 'nonsense' })])).toBeNull();
    const mate = played(['f3', 'e5', 'g4', 'Qh4#']);
    expect(resumableGame([oldRecord(1, { pgn: mate.pgn() })])).toBeNull();
    expect(resumableGame([])).toBeNull();
  });

  it('marks the resumable game as in progress', () => {
    const games = [oldRecord(5), oldRecord(4)];
    const resumable = resumableGame(games);
    expect(gameStatus(games[0], resumable)).toBe('In progress');
    expect(gameStatus(games[1], resumable)).toBe('Unfinished');
    expect(gameStatus(oldRecord(1, { result: '0-1' }), resumable)).toBe('Lost');
  });
});

describe('liveRecord and restoreGame', () => {
  it('stores the level id and the persona name, and restores the same game', () => {
    const chess = played(['e4', 'e5', 'Nf3']);
    const record = liveRecord({ chess, color: 'b', levelId: '600', result: '*', id: 'g1', date: '2026-12-08T10:00:00.000Z', opening: "King's Knight Opening", day: '2026.12.08' });
    expect(record).toMatchObject({ id: 'g1', source: '~600', level: '600', opponent: 'Bram', color: 'b', result: '*', opening: "King's Knight Opening", accuracy: null, categories: [] });
    expect(record.pgn).toContain('[White "Bram"]');
    expect(record.pgn).toContain('[Black "You"]');
    const restored = restoreGame(record, '400');
    expect(restored.color).toBe('b');
    expect(restored.levelId).toBe('600');
    expect(restored.chess.fen()).toBe(chess.fen());
    expect(restored.chess.history()).toEqual(['e4', 'e5', 'Nf3']);
    expect(restored.chess.turn()).toBe('b');
  });

  it('restores an old record with its level taken from the label', () => {
    const restored = restoreGame(oldRecord(1), 'full');
    expect(restored.levelId).toBe('400');
    expect(restored.color).toBe('w');
    expect(restored.chess.history()).toHaveLength(4);
  });

  it('uses the fallback level for a record that names none, and null for a broken PGN', () => {
    expect(restoreGame(oldRecord(1, { source: '?', opponent: '?' }), '1000').levelId).toBe('1000');
    expect(restoreGame(oldRecord(1, { pgn: '' }), '400')).toBeNull();
  });
});

describe('resigning an unfinished game', () => {
  it('is a loss for the player', () => {
    expect(resignedResult('w')).toBe('0-1');
    expect(resignedResult('b')).toBe('1-0');
  });

  it('sets the result and the PGN Result tag and keeps the moves', () => {
    const changes = resignChanges(oldRecord(1));
    expect(changes.result).toBe('0-1');
    const parsed = parsePgn(changes.pgn);
    expect(parsed.headers.Result).toBe('0-1');
    expect(parsed.chess.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(resignChanges(oldRecord(1, { color: 'b' })).result).toBe('1-0');
  });
});

describe('display helpers', () => {
  it('names the opponent by persona, also for old records, and keeps imported names', () => {
    expect(opponentName(oldRecord(1))).toBe('Pip');
    expect(opponentName({ source: 'Full strength', opponent: 'Bot (Full strength)' })).toBe('The Engine');
    expect(opponentName(imported(1))).toBe('Magnus');
  });

  it('counts finished games against the bot only', () => {
    expect(finishedGames([oldRecord(1, { result: '1-0' }), oldRecord(2), { ...imported(3), result: '1-0' }, oldRecord(4, { result: '1/2-1/2' })])).toBe(2);
  });

  it('gives the number of the next move', () => {
    expect(moveNumber(oldRecord(1))).toBe(3);
    expect(moveNumber({ pgn: 'broken' })).toBe(1);
  });

  it('groups dates as today, yesterday or earlier', () => {
    const now = new Date(2026, 11, 8, 20, 0);
    expect(dateGroup(new Date(2026, 11, 8, 17, 30).toISOString(), now, 'en-US')).toEqual({ group: 'Today', label: '5:30 PM' });
    expect(dateGroup(new Date(2026, 11, 7, 21, 12).toISOString(), now, 'en-US')).toEqual({ group: 'Yesterday', label: '9:12 PM' });
    expect(dateGroup(new Date(2026, 11, 3, 17, 30).toISOString(), now, 'en-US')).toEqual({ group: 'Earlier', label: 'Dec 3' });
    expect(dateGroup(new Date(2025, 11, 3, 17, 30).toISOString(), now, 'en-US')).toEqual({ group: 'Earlier', label: 'Dec 3, 2025' });
    expect(dateGroup(new Date(2026, 11, 9, 8, 0).toISOString(), now, 'en-US').group).toBe('Today');
    expect(dateGroup('not a date', now)).toEqual({ group: 'Earlier', label: '' });
  });
});

describe('self-play records', () => {
  const selfRecord = (extra = {}) =>
    liveRecord({ chess: played(['e4', 'e5', 'Nf3']), color: 'w', levelId: '600', result: '*', id: 's1', date: '2026-12-10T10:00:00.000Z', opening: null, day: '2026.12.10', selfPlay: true, ...extra });

  it('is tagged Self-play without a level and names the other side Yourself', () => {
    const record = selfRecord();
    expect(record).toMatchObject({ source: 'Self-play', opponent: 'Yourself', color: 'w', result: '*' });
    expect(record).not.toHaveProperty('level');
    expect(record).not.toHaveProperty('ended');
    expect(record.pgn).toContain('[White "You"]');
    expect(record.pgn).toContain('[Black "Yourself"]');
    expect(isSelfPlay(record)).toBe(true);
    expect(isSelfPlay(oldRecord(1))).toBe(false);
    expect(opponentName(record)).toBe('Yourself');
    expect(levelIdOf(record)).toBeNull();
  });

  it('restores as self-play with a real fallback level', () => {
    const restored = restoreGame(selfRecord(), 'self');
    expect(restored.selfPlay).toBe(true);
    expect(restored.levelId).toBe('400');
    expect(restored.chess.history()).toEqual(['e4', 'e5', 'Nf3']);
    expect(restoreGame(oldRecord(1), 'self')).toMatchObject({ selfPlay: false, levelId: '400' });
  });

  it('is the resumable game while unfinished, and not once ended', () => {
    expect(resumableGame([selfRecord(), oldRecord(1)]).id).toBe('s1');
    const ended = selfRecord({ ended: true });
    expect(ended).toMatchObject({ result: '*', ended: true });
    expect(resumableGame([ended, oldRecord(1)])).toBeNull();
    expect(gameStatus(ended, null)).toBe('Unfinished');
  });

  it('ends instead of resigning when a new game replaces it', () => {
    expect(closeChanges(selfRecord())).toEqual({ ended: true });
    expect(closeChanges(oldRecord(1)).result).toBe('0-1');
  });

  it('is left out of the progress numbers', () => {
    const won = selfRecord({ result: '1-0', id: 's2' });
    const games = [{ ...won, accuracy: 40, categories: ['Bad trade'] }, oldRecord(2, { result: '0-1', accuracy: 70 }), imported(3)];
    expect(statGames(games).map((g) => g.id)).toEqual(['old2', 'imp3']);
    expect(progressStats(statGames(games))).toMatchObject({ played: 2, recent: ['Lost'], accuracy: 70, common: null });
  });
});
