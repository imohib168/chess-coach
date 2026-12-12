import { LEVELS } from './bot.js';
import { SELF_PERSONA, botPersona } from './start.js';
import { gamePgn, parsePgn, resultFor } from './pgn.js';

const live = (game) => game && game.source !== 'Imported';
export const isSelfPlay = (game) => game?.source === SELF_PERSONA.label;
// Self-play games are practice, so the progress numbers leave them out.
export const statGames = (games) => games.filter((g) => !isSelfPlay(g));

// Records saved before the level id was stored name it only by label: source '~400', opponent 'Bot (~400)'.
export function levelIdOf(game, fallback = null) {
  if (isSelfPlay(game)) return fallback;
  if (LEVELS.some((l) => l.id === game?.level)) return game.level;
  const label = String(game?.opponent ?? '').match(/^Bot \((.+)\)$/)?.[1];
  const byLabel = LEVELS.find((l) => l.label === game?.source || l.label === label);
  if (byLabel) return byLabel.id;
  return LEVELS.find((l) => botPersona(l.id).name === game?.opponent)?.id ?? fallback;
}

// Only the newest game against the bot or yourself can be resumed, so older unfinished ones stay in history as they are.
// An ended self-play game keeps the result * but is over.
export function resumableGame(games) {
  const game = games.find(live);
  if (game?.result !== '*' || game.ended) return null;
  const parsed = parsePgn(String(game.pgn ?? ''));
  return parsed.error || parsed.chess.isGameOver() ? null : game;
}

export function liveRecord({ chess, color, levelId, result, id, date, opening, day, selfPlay = false, ended = false }) {
  const persona = selfPlay ? SELF_PERSONA : botPersona(levelId);
  const headers = { Date: day, White: color === 'w' ? 'You' : persona.name, Black: color === 'b' ? 'You' : persona.name, Result: result };
  return {
    id,
    date,
    source: persona.label,
    ...(selfPlay ? {} : { level: persona.level }),
    ...(ended ? { ended: true } : {}),
    opponent: persona.name,
    color,
    result,
    pgn: gamePgn(chess, headers),
    opening,
    counts: null,
    accuracy: null,
    categories: [],
  };
}

// The chess, colour and level of a saved game against the bot or yourself, or null when its PGN no longer loads.
export function restoreGame(game, fallbackLevel) {
  const parsed = parsePgn(String(game?.pgn ?? ''));
  if (parsed.error) return null;
  const fallback = LEVELS.some((l) => l.id === fallbackLevel) ? fallbackLevel : LEVELS[0].id;
  return { chess: parsed.chess, color: game.color === 'b' ? 'b' : 'w', levelId: levelIdOf(game, fallback) ?? LEVELS[0].id, selfPlay: isSelfPlay(game) };
}

export const resignedResult = (color) => (color === 'b' ? '1-0' : '0-1');

// The changes that turn an unfinished game into a loss by resignation.
export function resignChanges(game) {
  const result = resignedResult(game.color);
  const parsed = parsePgn(String(game.pgn ?? ''));
  return { result, pgn: parsed.error ? game.pgn : gamePgn(parsed.chess, { ...parsed.headers, Result: result }) };
}

// The changes that close an unfinished game before a new one starts: a self-play game just ends, others are resigned.
export const closeChanges = (game) => (isSelfPlay(game) ? { ended: true } : resignChanges(game));

export function opponentName(game) {
  const level = live(game) ? levelIdOf(game) : null;
  return level ? botPersona(level).name : String(game?.opponent ?? 'Opponent');
}

export function gameStatus(game, resumable) {
  if (resumable && game?.id === resumable.id) return 'In progress';
  return resultFor(game?.result, game?.color);
}

export const finishedGames = (games) => games.filter((g) => live(g) && g.result !== '*').length;

export function moveNumber(game) {
  const parsed = parsePgn(String(game?.pgn ?? ''));
  return parsed.error ? 1 : parsed.chess.moveNumber();
}

// The list group of a saved game and the short date shown in it: the time for Today and Yesterday, the day before that.
export function dateGroup(iso, now = new Date(), locale = undefined) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { group: 'Earlier', label: '' };
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86400000);
  const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (days <= 0) return { group: 'Today', label: time };
  if (days === 1) return { group: 'Yesterday', label: time };
  return { group: 'Earlier', label: date.toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }) };
}
