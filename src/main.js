import { Chess } from 'chess.js';
import { createBoard, pieceImage } from './board.js';
import { pieceUrl } from './pieces.js';
import { createEngine } from './engine.js';
import { LEVELS, fallbackMove, inOpening, levelById, lineValue, pickMove, searchLines } from './bot.js';
import { nullMoveFen, whatIfReport } from './coach.js';
import { BOT_OFFER_PLIES, DRAWN_PLIES, botOffersDraw, drawOfferReply, fiftyMoveNote, isDrawnPosition, makesThreefold, movesPlayed } from './draws.js';
import { fromUci, gameOverText, gameUntil, legalUciMoves, lineMoves, lineText, movePairs, navigatePly, positionAt, reviewPly, takeBack, toUci } from './game.js';
import { mistakeCandidates, optionDetails, tutorReport, verdictReport } from './reasoning.js';
import { bookPlies, loadOpenings, openingAt, openingNote, openingOf, openingTable } from './openings.js';
import { capturedPieces, materialBalance } from './material.js';
import { playSound, soundFor, unlockAudio } from './sound.js';
import { gameResult, parsePgn, pgnSummary, playerNames, resultFor } from './pgn.js';
import { LABELS, bestText, blunderWarning, gameLessons, judgeRetry, moveLabel, retryHint, reviewGame, topMistakes, walkStep } from './review.js';
import { deleteGame, loadGames, readSetting, saveGame, updateGame, writeSetting } from './storage.js';
import { evalDisplay } from './evalbar.js';
import { GRAPH, drawGraph, plyAt } from './evalgraph.js';
import { gamePhase, phaseOf, phaseStats, phaseText, progressStats, tallyText, verdictTally } from './stats.js';
import { reducedMotion } from './anim.js';
import { OPERA_GAME, SELF_PERSONA, SELF_PLAY, botPersona, gameFrames, startButtonText } from './start.js';
import { closeChanges, dateGroup, finishedGames, isSelfPlay, levelIdOf, liveRecord, moveNumber, opponentName, restoreGame, resumableGame, statGames } from './records.js';
import { NOTE_MAX, QUESTIONS } from './feedback.js';
import { SHORT_LABELS, dropNotation, firstSentence, moveWords, shortQuestion, theirMoveLine } from './strip.js';
import { version } from '../package.json';

const $ = (id) => document.getElementById(id);
const homeEl = $('home');
const gameView = $('game-view');
const moreButton = $('more');
const moreMenu = $('more-menu');
const takeBackButton = $('take-back');
const statusEl = $('status');
const movesEl = $('moves');
const soundButton = $('sound');
const coachToggle = $('coach-on');
const answersToggle = $('answers-on');
const whatIfButton = $('what-if');
const coachBody = $('coach-body');
const topBar = $('bar-top');
const bottomBar = $('bar-bottom');
const warnToggle = $('warn-on');
const reviewButton = $('review');
const reportBody = $('report-body');
const importDialog = $('import-dialog');
const importText = $('import-text');
const importCheck = $('import-check');
const gamesBody = $('games-body');
const offerButton = $('offer-draw');
const resignButton = $('resign');
const promptEl = $('game-prompt');
const evalToggle = $('eval-on');
const evalBar = $('evalbar');
const toastEl = $('board-toast');
const gameOverEl = $('game-over');
const optionDialog = $('option-dialog');
const unfinishedDialog = $('unfinished-dialog');
const resignDialog = $('resign-dialog');
const feedbackDialog = $('feedback-dialog');
const howSteps = document.querySelector('.how-steps');
const previewBar = $('preview-bar');
const panelEl = document.querySelector('.panel');
const toolbarEl = panelEl.querySelector('.toolbar');
const navEl = panelEl.querySelector('.nav');
const gameBar = $('game-bar');
const movesDialog = $('moves-dialog');
// Matches the CSS rules that stack the panel under the board.
const stackedLayout = window.matchMedia('(max-width: 699px), (max-width: 1099px) and (max-aspect-ratio: 23/20)');
// Without hover a tap on a move card picks its arrow; only Why? opens the details.
const hoverless = window.matchMedia('(hover: none)');
const COACH_SEARCH = { depth: 11, multipv: 5 };
const THREAT_SEARCH = { depth: 10, multipv: 3 };
const MOVE_SEARCH = { depth: 11, multipv: 1 };
const CHECK_SEARCH = { depth: 10, multipv: 1 };
const CHECK_TIMEOUT = 3000;
const CHECKING_DELAY = 150;
const VERDICT_MARKS = { Best: '!', Good: '\u2713', Inaccuracy: '?!', Mistake: '?', Blunder: '??' };
const OWN_MOVE_VIEW = { lines: [{ text: 'This was your move. Step forward to see their reply.', kind: 'note' }], arrows: [], marks: [] };
const COLOR_NAMES = { w: 'White', b: 'Black' };
const NAV_KEYS = { ArrowLeft: 'back', ArrowRight: 'forward', ArrowUp: 'first', Home: 'first', ArrowDown: 'last', End: 'last' };
const TAB_PANELS = { coach: 'panel-coach', moves: 'panel-moves', review: 'report' };
const VERDICT_ICONS = { Best: '\u2605', Good: '\u2713', Inaccuracy: '?!', Mistake: '?', Blunder: '??' };
const BOOK_ICON = '\u2261';
const RETRY_TRIES = 3;
const RESULT_CHIPS = { Won: 'W', Lost: 'L', Draw: 'D' };
const GAME_FILTERS = { all: 'All', won: 'Won', lost: 'Lost', draw: 'Draw', unfinished: 'Unfinished' };
const NO_GAMES = { won: 'No won games yet.', lost: 'No lost games yet.', draw: 'No drawn games yet.', unfinished: 'No unfinished games.' };
const FEEDBACK_AFTER = 3;
const IMPORT_CHECK_MS = 200;
const IMPORT_MAX_BYTES = 200 * 1024;
const IMPORT_ICONS = {
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" /></svg>',
  error: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.5v.01" /></svg>',
};
const TOAST_MS = 1400;
const DEMO_MS = 1500;
// Steps the Home board's game stays on its final checkmate before it starts over.
const DEMO_HOLD = 3;
const personAvatar = topBar.querySelector('.avatar').innerHTML;

const savedLevel = levelById(readSetting('level')).id;
const savedChoice = readSetting('level') === SELF_PLAY ? SELF_PLAY : savedLevel;
for (const [value, persona] of [...LEVELS.map((level) => [level.id, botPersona(level.id)]), [SELF_PLAY, SELF_PERSONA]]) {
  const label = Object.assign(document.createElement('label'), { className: value === SELF_PLAY ? 'bot-card self' : 'bot-card' });
  label.innerHTML = `<input type="radio" name="level" value="${value}" /><span class="bot-face"><svg class="bot-avatar" viewBox="0 0 48 48" aria-hidden="true">${persona.avatar}</svg><span class="bot-head"><span class="bot-name">${persona.name}</span><span class="level-pill">${persona.label}</span></span><span class="bot-style">${persona.style}</span><svg class="bot-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" /></svg></span>`;
  label.querySelector('input').checked = value === savedChoice;
  $('level').append(label);
}
for (const img of document.querySelectorAll('img[data-piece]')) img.src = pieceUrl({ color: img.dataset.piece[0], type: img.dataset.piece[1] });
const savedColor = document.querySelector(`input[name="color"][value="${readSetting('color')}"]`);
if (savedColor) savedColor.checked = true;
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

const engine = createEngine();
let engineState = 'loading';
engine.ready.then(
  () => {
    engineState = 'ready';
    update();
  },
  () => {
    engineState = 'failed';
    update();
  },
);

let chess = new Chess();
let playerColor = 'w';
let gameLevel = savedLevel;
// Set for a game where the player moves both sides; the coach still follows playerColor.
let selfPlay = false;
// Plies a game played from a reviewed position started with, which do not make it worth saving on their own.
let startPly = 0;
let orientation = 'w';
let botThinking = false;
let turnToken = 0;
let soundOn = readSetting('sound') !== 'off';
let coachOn = readSetting('coach') !== 'off';
let answersOn = readSetting('answers') === 'on';
let warnOn = readSetting('warning') !== 'off';
let evalOn = readSetting('evalbar') !== 'off';
let coachToken = 0;
let coachJob = null;
let coachView = null;
let whatIf = null;
let viewPly = null;
let revealed = false;
let verdictToken = 0;
let verdictJob = null;
let barJob = null;
// A move held back by the blunder check: shown on the board but not played yet.
let pending = null;
let checkToken = 0;
// Set while a finished, imported or saved game is shown for review only.
let loaded = null;
let gameRecord = null;
let reportOpen = false;
let reportToken = 0;
let reportJob = null;
let reportProgress = null;
// Set when the game ends by resignation or agreement, which chess.js does not know about.
let ended = null;
// 'offer' while the bot's draw offer is shown.
let prompt = null;
let drawAsking = false;
// The answer to the player's draw offer: status text and the coach's one-line reason.
let drawNote = null;
let lastBotOffer = null;
let activeTab = 'coach';
// A line from one of the coach's options played on the board; the game itself is not touched.
let preview = null;
let detailsOption = null;
// The move card picked by a tap on touch screens, or the option chip picked in the stacked layout: { key, arrow }.
let picked = null;
// The option the stacked layout explains in place of the details dialog.
let whyOption = null;
// Set while the answer state's line about their move is expanded to its full text.
let theirOpen = false;
// The guided review steps through every move, or with mistakes set only through the player's key moments.
let guide = null;
// One of the player's mistakes tried again from the position before it; the game itself is not touched.
let retry = null;
let retryToken = 0;
let coachArrows = { arrows: [], marks: [] };
let reviewMarks = { arrows: [], marks: [] };
// Answer sections the player folded, by heading; they reopen with the next question.
const closedSections = new Set();
let toastFen = null;
let toastTimer = null;
let overDismissed = false;
let demoTimer = null;
let unfinishedGame = null;
let unfinishedNext = null;
let importTimer = null;
const feedbackAnswers = {};
let feedbackSending = false;
let feedbackStep = 0;
let feedbackError = '';
let feedbackTimer = null;
let feedbackNote = '';
let gamesFilter = 'all';
let demoFrames = null;
const coachCache = new Map();
// White's engine score by FEN, from every search of a real game position, for the draw rules.
const evals = new Map();
const verdictCache = new Map();
// Real-position lines by FEN, so the verdict on the player's move reuses the coach's search of the position before it.
const positionLines = new Map();

// Recreated when Home switches between the demo and a resumable game, so one position never slides into the other.
let heroBoard = null;
let heroShows = null;
const board = createBoard($('board'), {
  getMoves: (square) => (retryOpen() ? new Chess(retry.fen).moves({ square, verbose: true }) : canPlayerMove() ? chess.moves({ square, verbose: true }) : []),
  onMove: playerMove,
  onSquareClick: (square) => {
    // The stacked layout's chip stays picked while the player moves; its arrow and text belong together.
    if (!stackedLayout.matches) unpick();
    return whatIfClick(square);
  },
});

function canPlayerMove() {
  return viewPly === null && !whatIf && !preview && !retry && !botThinking && !loaded && !pending && !isOver() && (selfPlay || chess.turn() === playerColor);
}

function retryOpen() {
  return retry !== null && !preview && !retry.checking && !retry.result?.ok && retry.misses < RETRY_TRIES;
}

function isOver() {
  return ended !== null || chess.isGameOver();
}

// The game's positions from the start up to and including the one after ply moves.
function positionFens(history, ply) {
  return [history[0]?.before ?? chess.fen(), ...history.slice(0, ply).map((m) => m.after)];
}

function noteEval(fen, lines) {
  if (lines?.length) evals.set(fen, (fen.split(' ')[1] === 'w' ? 1 : -1) * lineValue(lines[0]));
}

function recentScores(history, ply, count) {
  return positionFens(history, ply)
    .slice(-count)
    .map((fen) => evals.get(fen));
}

async function playerMove(move) {
  if (retry) {
    tryRetry(move);
    return;
  }
  if (!canPlayerMove()) return;
  const after = new Chess(chess.fen());
  let tried;
  try {
    tried = after.move(move);
  } catch {
    update();
    return;
  }
  if (warnOn && engineState === 'ready' && tried.color === playerColor) {
    const token = ++checkToken;
    pending = { move: tried, after, slow: false, text: null };
    update();
    const slow = setTimeout(() => {
      if (token !== checkToken) return;
      pending.slow = true;
      renderPending();
    }, CHECKING_DELAY);
    const history = chess.history({ verbose: true });
    const repeats = makesThreefold(positionFens(history, history.length), tried.after);
    const text = await blunderCheck(tried.before, toUci(tried), token, repeats);
    clearTimeout(slow);
    if (token !== checkToken) return;
    if (text) {
      pending.text = text;
      renderPending();
      if (stackedLayout.matches) renderCoach();
      (stackedLayout.matches ? coachBody.querySelector('.strip-warning .primary') : $('warning-back')).focus();
      return;
    }
    pending = null;
  }
  commitMove(move);
}

// Queued behind any bot or coach search; after CHECK_TIMEOUT the move is played unchecked and the
// check's searches still waiting in the queue are dropped.
async function blunderCheck(fen, uci, token, repeats) {
  let timedOut = false;
  const cancelled = () => timedOut || token !== checkToken;
  const check = async () => {
    const lines = positionLines.get(fen) ?? (await engine.analyse(fen, { ...CHECK_SEARCH, cancelled }));
    if (!lines.length || cancelled()) return null;
    const own = lines.find((l) => l.move === uci) ?? (await engine.analyse(fen, { ...CHECK_SEARCH, moves: [uci], cancelled }))[0];
    return own && !cancelled() ? blunderWarning(fen, uci, lines, own, repeats) : null;
  };
  const timeout = sleep(CHECK_TIMEOUT).then(() => {
    timedOut = true;
    return null;
  });
  return Promise.race([check().catch(() => null), timeout]);
}

function cancelPending() {
  checkToken++;
  pending = null;
}

function renderPending() {
  $('checking').hidden = !pending?.slow || pending.text !== null;
  $('warning').hidden = !pending?.text;
  $('warning-text').textContent = pending?.text ?? '';
}

function commitMove(move) {
  let result;
  try {
    result = chess.move(move);
  } catch {
    update();
    return;
  }
  moveSound(result);
  prompt = null;
  drawNote = null;
  update();
  refreshCoach();
  botTurn();
  // In self-play a move of the other side would cancel the verdict still being worked out for the player's move.
  if (result.color === playerColor) refreshVerdict();
  gameEnded();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function botTurn() {
  if (loaded || selfPlay || isOver() || chess.turn() === playerColor) return;
  const token = ++turnToken;
  botThinking = true;
  update();
  renderCoach();

  const level = levelById(gameLevel);
  const delay = 400 + Math.random() * 400;
  const started = performance.now();
  const fen = chess.fen();
  let lines = null;
  try {
    lines = await engine.analyse(fen, { depth: level.depth, multipv: searchLines(level, fen) });
  } catch {
    if (engineState === 'failed') {
      if (token === turnToken) {
        botThinking = false;
        update();
        renderCoach();
      }
      return;
    }
    // The engine crashed or hung on this position and restarts itself, so the game goes on without it.
  }
  await sleep(delay - (performance.now() - started));
  if (token !== turnToken) return;

  noteEval(fen, lines);
  const history = chess.history({ verbose: true });
  const scores = recentScores(history, history.length, BOT_OFFER_PLIES);
  const uci = lines ? pickMove(lines, legalUciMoves(chess), level, Math.random, inOpening(fen)) : fallbackMove(chess.fen());
  if (uci) moveSound(chess.move(fromUci(uci)));
  if (!isOver() && botOffersDraw(chess.fen(), scores, lastBotOffer)) {
    prompt = 'offer';
    lastBotOffer = movesPlayed(chess.fen());
  }
  botThinking = false;
  update();
  // A reviewing player keeps the coach for the position they are looking at; it refreshes when they return.
  if (viewPly === null) refreshCoach();
  gameEnded();
}

function moveSound(move) {
  if (soundOn) playSound(soundFor(move, chess));
}

function renderSoundButton() {
  soundButton.dataset.tip = soundOn ? 'Sound on' : 'Sound off';
  soundButton.setAttribute('aria-pressed', String(soundOn));
  $('sound-on').checked = soundOn;
}

function cancelBot() {
  turnToken++;
  if (botThinking) engine.stop();
  botThinking = false;
}

function newGame() {
  const choice = chosen('color');
  writeSetting('color', choice);
  const level = chosen('level');
  writeSetting('level', level);
  selfPlay = level === SELF_PLAY;
  if (!selfPlay) gameLevel = level;
  resetGame(new Chess(), choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice);
}

// names is set for a game loaded for review only.
function resetGame(next, color, names = null) {
  cancelBot();
  cancelPending();
  playerColor = color;
  orientation = color;
  chess = next;
  viewPly = null;
  loaded = names ? { names } : null;
  preview = null;
  guide = null;
  retry = null;
  retryToken++;
  gameRecord = null;
  startPly = 0;
  ended = null;
  prompt = null;
  drawNote = null;
  lastBotOffer = null;
  reportOpen = false;
  reportToken++;
  reportProgress = null;
  verdictToken++;
  overDismissed = false;
  coachCache.clear();
  verdictCache.clear();
  positionLines.clear();
  evals.clear();
  engine.newGame();
  update();
  refreshCoach();
  botTurn();
}

// Must run before botTurn queues a search, so stopping a coach search never stops the bot's.
// While the bot is thinking a stale coach search is left to finish instead, because stop() would
// end the bot's search if that is the one running. A pending verdict is queued ahead of any coach
// search, so while one exists the running search is the bot's or the verdict's and is left alone too.
// The same holds for a game review search and a blunder check, which may be the one running.
async function refreshCoach() {
  const token = ++coachToken;
  const cancelled = () => token !== coachToken;
  if (coachJob !== null && !botThinking && verdictJob === null && reportJob === null && !pending && !retry?.checking) engine.stop();
  whatIf = null;
  whyOption = null;
  theirOpen = false;
  revealed = answersOn;
  closedSections.clear();
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  const move = history[ply - 1];
  if (!coachOn || !move || (move.color === playerColor && viewPly === null && !loaded)) {
    coachView = null;
    renderCoach();
    return;
  }
  if (move.color === playerColor) {
    coachView = OWN_MOVE_VIEW;
    renderCoach();
    return;
  }
  const key = move.before + move.lan;
  const cached = coachCache.get(ply);
  if (cached?.key === key) {
    coachView = cached.view;
    renderCoach();
    return;
  }
  const over = viewPly === null && chess.isGameOver();
  if (engineState !== 'ready' || over) {
    coachView = tutorReport(move, over ? 'over' : 'unavailable');
    renderCoach();
    return;
  }
  coachView = tutorReport(move, 'pending');
  renderCoach();
  coachJob = token;
  try {
    const real = await engine.analyse(move.after, { ...COACH_SEARCH, cancelled });
    if (real.length && !cancelled()) {
      positionLines.set(move.after, real);
      noteEval(move.after, real);
    }
    const nullFen = nullMoveFen(move.after);
    const nullMove = nullFen && !cancelled() ? await engine.analyse(nullFen, { ...THREAT_SEARCH, cancelled }) : null;
    if (cancelled()) return;
    const sign = move.after.split(' ')[1] === 'w' ? 1 : -1;
    const drawn = isDrawnPosition(move.after, recentScores(history, ply, DRAWN_PLIES));
    const before = evals.has(move.before) ? sign * evals.get(move.before) : null;
    coachView = tutorReport(move, { real, nullMove, drawn, before });
    renderCoach();
    const candidates = [];
    for (const candidate of mistakeCandidates(move.after, real, nullMove)) {
      const line = candidate.line ?? (await engine.analyse(move.after, { ...MOVE_SEARCH, moves: candidate.moves, cancelled }))[0];
      if (cancelled()) return;
      if (line) candidates.push({ ...candidate, line });
    }
    coachView = tutorReport(move, { real, nullMove, candidates, drawn, before });
    coachCache.set(ply, { key, view: coachView });
  } catch {
    if (cancelled()) return;
    coachView = tutorReport(move, 'unavailable');
  } finally {
    if (coachJob === token) coachJob = null;
  }
  renderCoach();
}

// Queued after botTurn so the bot's search always runs first.
async function refreshVerdict() {
  const token = ++verdictToken;
  const cancelled = () => token !== verdictToken;
  const history = chess.history({ verbose: true });
  const ply = history.length;
  const move = history[ply - 1];
  if (!coachOn || engineState !== 'ready' || move?.color !== playerColor) return;
  verdictJob = token;
  try {
    if (!(await analyseMove(move, ply, cancelled))) return;
  } catch {
    return;
  } finally {
    if (verdictJob === token) verdictJob = null;
  }
  update();
  renderCoach();
}

// Shared by the live verdict and the game review; best and own are kept for the review.
async function analyseMove(move, ply, cancelled) {
  const lines = await linesAt(move.before, cancelled);
  if (!lines.length || cancelled()) return false;
  const uci = toUci(move);
  const own = lines.find((l) => l.move === uci) ?? (await engine.analyse(move.before, { ...MOVE_SEARCH, moves: [uci], cancelled }))[0];
  if (!own || cancelled()) return false;
  const repeats = makesThreefold(positionFens(chess.history({ verbose: true }), ply - 1), move.after);
  verdictCache.set(ply, { key: move.before + move.lan, verdict: verdictReport(move.before, uci, lines, own, repeats), best: lines[0], own });
  return true;
}

async function linesAt(fen, cancelled) {
  let lines = positionLines.get(fen);
  if (!lines) {
    lines = await engine.analyse(fen, { ...COACH_SEARCH, cancelled });
    if (lines.length && !cancelled()) {
      positionLines.set(fen, lines);
      noteEval(fen, lines);
    }
  }
  return lines;
}

function verdictAt(ply, history) {
  const move = history[ply - 1];
  const cached = verdictCache.get(ply);
  return move && cached?.key === move.before + move.lan ? cached.verdict : null;
}

// The verdict on the player's move heads the card for the bot's reply, or for the move itself when reviewing it.
function verdictLine() {
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  const own = history[ply - 1]?.color === playerColor ? ply : ply - 1;
  if (history[own - 1]?.color !== playerColor) return null;
  const verdict = verdictAt(own, history);
  if (verdict) return { verdict };
  return viewPly === null && verdictJob !== null ? { text: 'Checking your move...', kind: 'note' } : null;
}

const paragraph = ({ text, kind }) => Object.assign(document.createElement('p'), { className: kind, textContent: text });

function card(className, title) {
  const box = element('section', `card ${className}`);
  if (title) box.append(element('h3', 'card-title', title));
  return box;
}

function verdictCard({ label, text }) {
  const box = card(`verdict-card ${label.toLowerCase()}`);
  // The text opens with "Your move Nf3: Best." which the badge already shows.
  const head = text.match(/^Your move (\S+): \w+\.\s*/);
  const badge = element('div', 'verdict-badge');
  const icon = element('span', 'verdict-icon', VERDICT_ICONS[label]);
  icon.setAttribute('aria-hidden', 'true');
  badge.append(icon, element('strong', 'verdict-label', label));
  if (head) badge.append(element('span', 'verdict-move', `Your move ${head[1]}`));
  box.append(badge);
  const reason = head ? text.slice(head[0].length) : text;
  if (reason) box.append(element('p', 'verdict-reason', reason));
  return box;
}

function thinkingCard(text = 'Bot is thinking...') {
  const box = card('thinking-card');
  const dots = element('span', 'dots');
  dots.setAttribute('aria-hidden', 'true');
  dots.append(element('i', ''), element('i', ''), element('i', ''));
  box.append(dots, element('span', '', engineState === 'loading' ? 'Loading the engine...' : text));
  return box;
}

// The opening the option's move enters, if the position after it has a name.
function optionOpening(option) {
  const after = lineMoves(option.fen, [option.line.move], 1)[0]?.after;
  return after ? openingAt(openingTable(), after) : null;
}

function optionRow(option, kind) {
  const { label, san, reason, move } = option;
  const row = element('li', 'option-item');
  const button = element('button', `option tone-${kind}`);
  button.type = 'button';
  button.title = 'See why';
  const name = element('strong', 'option-move', san);
  const opening = optionOpening(option);
  if (opening) name.append(element('span', 'option-opening', ` \u00b7 ${opening.name}`));
  button.append(element('span', `option-chip tone-${label === 'Best' ? 'best' : kind}`, label), name, element('span', 'option-reason', reason));
  // A sibling of the card, since a button cannot hold another button.
  const why = element('button', 'option-why', 'Why? ›');
  why.type = 'button';
  why.setAttribute('aria-label', `Why ${san}?`);
  why.addEventListener('click', () => openDetails(option));
  const key = move && `${option.fen} ${move}`;
  const touch = hoverless.matches;
  if (touch && move) {
    button.dataset.key = key;
    button.setAttribute('aria-pressed', String(picked?.key === key));
  }
  // With hover the whole card opens the details, so Why? would only add a second tab stop.
  if (!touch) why.tabIndex = -1;
  const arrow = move && { from: move.slice(0, 2), to: move.slice(2, 4) };
  button.addEventListener('click', () => {
    if (!hoverless.matches || !move) openDetails(option);
    else if (!preview) pick(picked?.key === key ? null : { key, arrow });
  });
  if (move) {
    // Touch browsers fire these on a tap too; there the picked card owns the focus.
    const focus = () => hoverless.matches || board.focusArrow(preview ? null : arrow);
    const blur = () => hoverless.matches || board.focusArrow(null);
    row.addEventListener('mouseenter', focus);
    button.addEventListener('focus', focus);
    row.addEventListener('mouseleave', blur);
    button.addEventListener('blur', blur);
  }
  row.append(button, why);
  return row;
}

function pick(next) {
  picked = next;
  for (const card of coachBody.querySelectorAll('[data-key][aria-pressed]')) card.setAttribute('aria-pressed', String(card.dataset.key === next?.key));
  board.focusArrow(next?.arrow ?? null);
}

function unpick() {
  if (picked) pick(null);
}

const optionTone = (option) => (option.label === 'Best' ? 'best' : option.label === 'Tempting mistake' ? 'mistake' : 'good');

function openDetails(option) {
  detailsOption = option;
  const details = optionDetails(option);
  $('option-title').textContent = option.san;
  const nodes = [element('p', `option-verdict tone-${optionTone(option)}`, details.verdict)];
  const opening = optionOpening(option);
  if (opening) {
    nodes.push(element('h3', '', 'Opening'), element('p', 'option-opening-name', opening.name));
    const note = openingNote(opening.name);
    if (note) nodes.push(element('p', 'note', note));
  }
  nodes.push(...detailSections(option, details));
  $('option-body').replaceChildren(...nodes);
  $('option-show').disabled = !details.moves.length || pending !== null;
  optionDialog.showModal();
}

// Why, Think ahead, Remember and the engine's line behind Show the moves: the details dialog and the stacked layout's Why view.
function detailSections(option, details) {
  const why = option.label === 'Tempting mistake' ? 'tempting' : option.label === 'Also fine' ? 'also fine' : option.label.toLowerCase();
  const nodes = [element('h3', '', `Why it's ${why}`), element('p', '', details.why.join(' '))];
  nodes.push(element('h3', '', 'Think ahead'), element('p', '', details.ahead));
  nodes.push(element('h3', '', 'Remember'), element('p', 'option-remember', details.remember));
  if (details.moves.length) {
    const line = element('p', 'option-line', `The engine expects: ${lineText(details.moves)}`);
    line.hidden = true;
    const toggle = element('button', 'ghost option-moves-toggle', 'Show the moves');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => {
      line.hidden = !line.hidden;
      toggle.textContent = line.hidden ? 'Show the moves' : 'Hide the moves';
      toggle.setAttribute('aria-expanded', String(!line.hidden));
    });
    nodes.push(toggle, line);
  }
  return nodes;
}

function startPreview(option) {
  const moves = lineMoves(option.fen, option.line.pv);
  if (!moves.length || pending) return;
  preview = { fen: option.fen, san: option.san, moves, index: 1 };
  update();
  renderCoach();
  $('preview-back').focus();
}

function stopPreview() {
  if (!preview) return;
  preview = null;
  update();
  renderCoach();
}

function previewArrows() {
  const next = preview.moves[preview.index];
  return next ? [{ from: next.from, to: next.to, color: 'blue' }] : [];
}

function renderPreview() {
  previewBar.hidden = !preview;
  if (!preview) return;
  const step = preview.index ? `move ${preview.index} of ${preview.moves.length}` : 'before it starts';
  $('preview-text').textContent = `Preview of the engine's line with ${preview.san}, ${step}. Your game is paused.`;
}

function boardView(fen, last) {
  const shown = new Chess(fen);
  return {
    board: shown.board(),
    orientation,
    lastMove: last ? { from: last.from, to: last.to } : null,
    check: shown.inCheck() ? shown.findPiece({ type: 'k', color: shown.turn() })[0] : null,
  };
}

function previewBoard() {
  const last = preview.moves[preview.index - 1];
  return boardView(last?.after ?? preview.fen, last);
}

// The tried move stays on the board while it is checked and when it works; a miss goes back to the position.
function retryBoard() {
  const shown = retry.tried && (retry.checking || retry.result?.ok);
  return boardView(shown ? retry.tried.after : retry.fen, shown ? retry.tried : null);
}

function drawArrows() {
  if (preview || retry || (guide && activeTab === 'review')) unpick();
  if (preview) board.setArrows(previewArrows());
  else if (retry || (guide && activeTab === 'review')) board.setArrows(reviewMarks.arrows, reviewMarks.marks);
  else {
    board.setArrows(coachArrows.arrows, coachArrows.marks);
    if (picked) board.focusArrow(picked.arrow);
  }
}

// Each heading of the answer starts a section that can be folded; options become rows.
function answerSections(lines) {
  const sections = [];
  let body = null;
  let list = null;
  for (const line of lines) {
    if (line.kind === 'heading') {
      const details = element('details', 'answer-section');
      details.open = !closedSections.has(line.text);
      details.addEventListener('toggle', () => (details.open ? closedSections.delete(line.text) : closedSections.add(line.text)));
      details.append(element('summary', '', line.text));
      body = element('div', 'answer-body');
      details.append(body);
      sections.push(details);
      list = null;
      continue;
    }
    if (!body) {
      body = element('div', 'answer-body');
      sections.push(body);
    }
    if (line.option) {
      if (!list) {
        list = element('ul', 'options');
        const hint = hoverless.matches ? 'Tap a move to show it on the board. Tap Why? to see why.' : "Click a move to see why it's rated this way.";
        body.append(element('p', 'options-hint', hint), list);
      }
      list.append(optionRow(line.option, line.kind));
    } else {
      body.append(paragraph(line));
    }
  }
  return sections;
}

function summaryCard() {
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  const shown = positionAt(chess, ply);
  const lead = (playerColor === 'w' ? 1 : -1) * materialBalance(shown.board());
  const labels = [];
  for (let i = 1; i <= ply; i++) {
    const verdict = history[i - 1].color === playerColor ? verdictAt(i, history) : null;
    if (verdict) labels.push(verdict.label);
  }
  const tally = verdictTally(labels);
  const box = card('summary-card', 'This game');
  const facts = element('dl', 'summary');
  const fact = (term, value) => facts.append(element('dt', '', term), element('dd', '', value));
  fact('Move', String(shown.moveNumber()));
  fact('Phase', gamePhase(shown.board(), shown.moveNumber()));
  fact('Material', lead === 0 ? 'Level' : lead > 0 ? `You are up ${lead}` : `You are down ${-lead}`);
  fact('Your moves', tally.length ? tallyText(tally) : 'None graded yet');
  const opening = openingOf(openingTable(), history.slice(0, ply).map((m) => m.after));
  if (opening) fact('Opening', opening.name);
  box.append(facts);
  const note = opening && openingNote(opening.name);
  if (note) box.append(element('p', 'opening-note', note));
  return box;
}

function renderCoach() {
  coachToggle.checked = coachOn;
  answersToggle.checked = answersOn;
  answersToggle.disabled = !coachOn;
  $('coach-off').hidden = coachOn;
  whatIfButton.hidden = !coachOn;
  whatIfButton.disabled = viewPly !== null || loaded !== null || preview !== null || retry !== null;
  whatIfButton.setAttribute('aria-pressed', String(whatIf !== null));
  const whatIfItem = $('menu-what-if');
  whatIfItem.hidden = whatIfButton.hidden;
  whatIfItem.disabled = whatIfButton.disabled;
  whatIfItem.setAttribute('aria-pressed', String(whatIf !== null));
  const stacked = stackedLayout.matches;
  // The stacked layout's strip keeps the status line while the coach is off.
  coachBody.hidden = !coachOn && !stacked;
  renderEval();
  if (!coachOn) {
    picked = null;
    whyOption = null;
    gameView.classList.remove('why-open');
    if (stacked) coachBody.replaceChildren(...(pending?.text ? [stripWarning()] : stripStatus()));
    coachArrows = { arrows: [], marks: [] };
    drawArrows();
    return;
  }
  const view = whatIf?.view ?? coachView;
  // In self-play the player makes the other side's move too, so the verdict shows while they choose it.
  const waiting = !whatIf && selfPlay && viewPly === null && !loaded && !isOver() && chess.turn() !== playerColor;
  const thinking = !whatIf && viewPly === null && botThinking;
  if (stacked) {
    renderStrip(view, waiting, thinking);
    return;
  }
  gameView.classList.remove('why-open');
  const verdict = !whatIf && (coachView || waiting) ? verdictLine() : null;
  const declined = !whatIf && viewPly === null && drawNote?.coach ? { text: drawNote.coach, kind: 'info' } : null;
  const nodes = [];
  if (verdict?.verdict) nodes.push(verdictCard(verdict.verdict));
  else if (verdict) nodes.push(paragraph(verdict));
  if (declined) nodes.push(paragraph(declined));
  if (thinking) nodes.push(thinkingCard());
  if (view) {
    const title = whatIf ? 'What if' : view === OWN_MOVE_VIEW ? null : 'Their move';
    const box = card(title ? 'move-card' : 'note-card', title);
    box.append(...view.lines.map(paragraph));
    nodes.push(box);
  } else if (waiting) {
    nodes.push(paragraph({ text: `Now make ${COLOR_NAMES[chess.turn()]}'s move. The coach explains it once it is played.`, kind: 'note' }));
  } else if (!thinking) {
    nodes.push(paragraph({ text: 'After each of their moves the coach explains what it does.', kind: 'note' }));
  }
  const arrows = [...(view?.arrows ?? [])];
  if (view?.question) {
    const box = card('question-card', 'Your turn');
    box.append(element('p', 'question', view.question));
    nodes.push(box);
    if (!revealed) {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'reveal', textContent: 'Show answer' });
      button.addEventListener('click', () => {
        revealed = true;
        renderCoach();
        coachBody.querySelector('.answer-section summary')?.focus();
      });
      box.append(button);
    } else if (view.answer === 'pending') {
      box.append(paragraph({ text: 'Working out the answer...', kind: 'note' }));
    } else {
      nodes.push(...answerSections(view.answer.lines));
      arrows.push(...view.answer.arrows);
    }
  }
  if (!whatIf) nodes.push(summaryCard());
  coachBody.replaceChildren(...nodes);
  // A new position, or leaving the answer, drops the picked card.
  if (!coachBody.querySelector('.option[aria-pressed="true"]')) picked = null;
  coachArrows = { arrows, marks: view?.marks ?? [] };
  drawArrows();
}

// Phones and portrait tablets show one moment at a time in a strip under the board, so nothing covers the board.
function renderStrip(view, waiting, thinking) {
  const nodes = stripStatus();
  const arrows = [...(view?.arrows ?? [])];
  const options = !whatIf && view?.question && revealed && view.answer !== 'pending' ? view.answer.lines.filter((l) => l.option).map((l) => l.option) : [];
  if (!options.length) whyOption = null;
  if (isOver() && viewPly === null && !loaded) {
    nodes.push(stripOver());
  } else if (whatIf) {
    const box = card('move-card', 'What if');
    box.append(...view.lines.map(paragraph));
    nodes.push(box);
  } else if (options.length) {
    if (!whyOption) nodes.push(stripTheirMove(view));
    nodes.push(...(whyOption ? stripWhy(options) : stripAnswer(options)));
    options.forEach((option, i) => {
      const { move } = option;
      if (move) arrows.push({ from: move.slice(0, 2), to: move.slice(2, 4), color: optionArrowColor(option, i), badge: String(i + 1) });
    });
  } else {
    // The verdict shows from the player's move until the bot replies; then their move takes the strip.
    const verdict = thinking || waiting || view === OWN_MOVE_VIEW ? verdictLine() : null;
    if (verdict?.verdict) nodes.push(stripVerdict(verdict.verdict));
    else if (verdict) nodes.push(paragraph(verdict));
    if (thinking) nodes.push(thinkingCard('Their turn. The bot is thinking...'));
    if (waiting) nodes.push(paragraph({ text: `Now make ${COLOR_NAMES[chess.turn()]}'s move. The coach explains it once it is played.`, kind: 'note' }));
    else if (view === OWN_MOVE_VIEW) nodes.push(paragraph({ ...view.lines[0], text: firstSentence(view.lines[0].text) }));
    else if (view) nodes.push(...stripGrade(), ...stripQuestion(view));
    else if (!thinking) nodes.push(paragraph({ text: 'After each of their moves the coach explains what it does.', kind: 'note' }));
  }
  gameView.classList.toggle('why-open', whyOption !== null);
  // The blunder warning takes the strip, since the board shows the held-back move.
  coachBody.replaceChildren(...(pending?.text ? [stripWarning()] : nodes));
  if (!options.length) picked = null;
  coachArrows = { arrows, marks: view?.marks ?? [] };
  drawArrows();
}

// One short line for what the turn line does not say on its own: check, a draw offer's answer, the end, or a past move.
function stripStatus() {
  const history = chess.history({ verbose: true });
  let text = null;
  if (viewPly !== null) text = firstSentence(reviewNote(history));
  else if (!coachOn || loaded || isOver() || engineState === 'failed') text = liveStatus();
  else text = [chess.inCheck() ? firstSentence(turnStatus()) : null, drawNote?.coach ?? drawNote?.status, fiftyMoveNote(chess.fen())].filter(Boolean).join(' ');
  if (!text) return [];
  const line = element('p', 'strip-status', text);
  line.classList.toggle('over', isOver() && viewPly === null);
  line.classList.toggle('reviewing', viewPly !== null);
  return [line];
}

// The grade of the player's last move stays on top of their reply until the player moves again, however late it arrives.
function stripGrade() {
  const verdict = viewPly === null ? verdictLine()?.verdict : null;
  if (!verdict) return [];
  return [element('p', `strip-grade ${verdict.label.toLowerCase()}`, `Your move: ${verdict.label}`)];
}

// Their move and the problem stay readable above the chips, in one line with the grade that expands on a tap.
function stripTheirMove(view) {
  const button = element('button', 'strip-their');
  button.type = 'button';
  button.setAttribute('aria-expanded', String(theirOpen));
  const text = element('span', 'strip-their-text');
  const verdict = viewPly === null ? verdictLine()?.verdict : null;
  if (verdict) text.append(element('span', `strip-grade ${verdict.label.toLowerCase()}`, `Your move: ${verdict.label}`), ' \u00b7 ');
  const history = chess.history({ verbose: true });
  const move = history[(viewPly ?? history.length) - 1];
  text.append(element('strong', '', 'Their move: '), theirMoveLine(move.before, toUci(move), view.question));
  button.append(text);
  button.addEventListener('click', () => {
    theirOpen = !theirOpen;
    button.setAttribute('aria-expanded', String(theirOpen));
  });
  return button;
}

function stripWarning() {
  const box = element('section', 'strip-warning');
  box.setAttribute('role', 'alert');
  const play = element('button', 'secondary', 'Play it anyway');
  const back = element('button', 'primary', 'Choose another move');
  play.type = back.type = 'button';
  play.addEventListener('click', playAnyway);
  back.addEventListener('click', chooseAnother);
  const buttons = element('div', 'strip-over-buttons');
  buttons.append(play, back);
  box.append(element('p', 'strip-warning-text', pending.text), buttons);
  return box;
}

function stripBlock(className, title, text) {
  const box = element('section', `strip-block ${className}`);
  box.append(element('h3', 'strip-label', title), element('p', 'strip-text', text));
  return box;
}

function stripQuestion(view) {
  const nodes = [stripBlock('their', 'Their move', dropNotation(firstSentence(view.lines[0].text)))];
  if (!view.question) {
    const note = view.lines.find((l) => l.kind === 'note');
    if (note) nodes.push(paragraph(note));
    return nodes;
  }
  nodes.push(stripBlock('turn', 'Your turn', shortQuestion(view.question)));
  if (revealed) {
    nodes.push(paragraph({ text: 'Working out the answer...', kind: 'note' }));
    return nodes;
  }
  const button = element('button', 'reveal primary', 'Show answer');
  button.type = 'button';
  button.addEventListener('click', () => {
    revealed = true;
    renderCoach();
    (coachBody.querySelector('.strip-chip') ?? $('panel-coach')).focus();
  });
  nodes.push(button);
  return nodes;
}

// The reason after "Your move Nf3: Good." shortened to its first sentence; the rest is in the review.
function stripVerdict({ label, text }) {
  const head = text.match(/^Your move \S+: \w+\.\s*/)?.[0] ?? '';
  const rest = text.slice(head.length);
  return verdictCard({ label, text: head + (rest ? firstSentence(rest) : '') });
}

const optionKey = (option) => `${option.fen} ${option.move ?? option.san}`;
const optionArrow = ({ move }) => move && { from: move.slice(0, 2), to: move.slice(2, 4) };
const optionArrowColor = (option, i) => (option.label === 'Tempting mistake' ? 'orange' : i === 0 && option.label === 'Best' ? 'best' : 'green');

function optionTitle(option) {
  const words = option.move ? moveWords(option.fen, option.move) : null;
  return `${option.label}: ${words ?? option.san}`;
}

// The chips, the picked option's title and reason, and Back, Why? and Next. Picking changes them in place.
function stripAnswer(options) {
  let index = Math.max(0, options.findIndex((o) => optionKey(o) === picked?.key));
  const chips = element('div', 'strip-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Your options');
  const title = element('p', 'strip-option-title');
  const reason = element('p', 'strip-text strip-option-reason');
  const back = element('button', 'strip-step');
  const next = element('button', 'strip-step');
  const why = element('button', 'strip-why-button secondary', 'Why?');
  back.type = next.type = why.type = 'button';
  back.setAttribute('aria-label', 'Previous option');
  next.setAttribute('aria-label', 'Next option');
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>';
  next.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>';
  const show = (i) => {
    index = i;
    const option = options[i];
    pick({ key: optionKey(option), arrow: optionArrow(option) });
    title.className = `strip-option-title tone-${optionTone(option)}`;
    title.textContent = optionTitle(option);
    reason.textContent = option.reason;
    back.disabled = i === 0;
    next.disabled = i === options.length - 1;
  };
  options.forEach((option, i) => {
    const chip = element('button', `strip-chip tone-${optionTone(option)}`, `${i + 1} ${SHORT_LABELS[option.label] ?? option.label}`);
    chip.type = 'button';
    chip.dataset.key = optionKey(option);
    chip.setAttribute('aria-pressed', String(i === index));
    chip.setAttribute('aria-label', `${i + 1} ${SHORT_LABELS[option.label] ?? option.label}: ${option.san}`);
    chip.addEventListener('click', () => show(i));
    chips.append(chip);
  });
  back.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  why.addEventListener('click', () => {
    whyOption = options[index];
    renderCoach();
    coachBody.querySelector('.strip-why-title')?.focus();
  });
  show(index);
  const steps = element('div', 'strip-steps');
  steps.append(back, why, next);
  const detail = element('div', 'strip-option');
  detail.append(title, reason);
  return [chips, detail, steps];
}

function stripWhy(options) {
  const option = options.find((o) => optionKey(o) === optionKey(whyOption)) ?? options[0];
  const number = options.indexOf(option) + 1;
  const box = element('section', 'strip-why');
  const title = element('h3', `strip-why-title tone-${optionTone(option)}`, `${number} ${optionTitle(option)}`);
  title.tabIndex = -1;
  box.append(title, ...detailSections(option, optionDetails(option)));
  const done = element('button', 'primary strip-done', 'Done');
  done.type = 'button';
  done.addEventListener('click', closeWhy);
  box.append(done);
  return [box];
}

function closeWhy() {
  whyOption = null;
  renderCoach();
  coachBody.querySelector('.strip-why-button')?.focus();
}

function stripOver() {
  const box = element('section', 'strip-over');
  const review = element('button', 'secondary', 'Review game');
  const again = element('button', 'primary', 'New game');
  review.type = again.type = 'button';
  review.addEventListener('click', showReview);
  again.addEventListener('click', leaveGame);
  const buttons = element('div', 'strip-over-buttons');
  buttons.append(review, again);
  box.append(element('p', 'strip-over-stats', overStats()), buttons);
  return box;
}

// White's score for the position after ply moves, from any search of it, or from the verdict's line
// for the player's own move, which scores the position that move leads to.
function scoreAt(ply, history) {
  const shown = positionAt(chess, ply);
  if (shown.isCheckmate()) return (shown.turn() === 'w' ? 1 : -1) * lineValue({ mate: 0 });
  if (shown.isDraw()) return 0;
  const fen = shown.fen();
  if (evals.has(fen)) return evals.get(fen);
  const move = history[ply - 1];
  const cached = verdictCache.get(ply);
  if (move && cached?.key === move.before + move.lan) return (move.color === 'w' ? 1 : -1) * lineValue(cached.own);
  return null;
}

// With the coach off nothing else scores the shown position, so the bar queues a short search of its own.
// A stale one is stopped under refreshCoach's rule, before botTurn queues the bot's search (update() runs first).
// A finished job is kept until the position changes, so a search that found nothing is not repeated.
function scoreForBar(fen) {
  if (barJob && barJob.fen !== fen) {
    if (!barJob.done && !botThinking && coachJob === null && verdictJob === null && reportJob === null && !pending && !retry?.checking) engine.stop();
    barJob = null;
  }
  if (!fen || barJob || engineState !== 'ready' || evals.has(fen)) return;
  const job = { fen, done: false };
  barJob = job;
  engine
    .analyse(fen, { ...CHECK_SEARCH, cancelled: () => barJob !== job })
    .then((lines) => {
      if (barJob === job) noteEval(fen, lines);
    })
    .catch(() => {})
    .finally(() => {
      job.done = true;
      if (barJob === job) renderEval();
    });
}

function renderEval() {
  evalToggle.checked = evalOn;
  evalBar.hidden = !evalOn;
  if (evalBar.hidden) {
    scoreForBar(null);
    return;
  }
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  // During a retry the bar would give the answer away.
  const secret = retry !== null || (viewPly === null && !loaded && !isOver() && Boolean(coachView?.question) && !revealed);
  const score = secret ? null : scoreAt(ply, history);
  // On the bot's turn its own search scores the position.
  const botScores = viewPly === null && !loaded && !selfPlay && !isOver() && chess.turn() !== playerColor;
  scoreForBar(coachOn || secret || botScores || score !== null ? null : positionFens(history, ply)[ply]);
  const shown = evalDisplay(score);
  evalBar.classList.toggle('flipped', orientation === 'b');
  evalBar.classList.toggle('secret', secret);
  evalBar.style.setProperty('--white', String(shown?.share ?? 0.5));
  const label = evalBar.querySelector('.evalbar-label');
  label.textContent = secret ? '?' : (shown?.label ?? '');
  label.dataset.end = shown ? (shown.leader === orientation ? 'near' : 'far') : 'mid';
  label.dataset.on = shown?.leader === 'b' ? 'dark' : 'light';
  const text = secret ? 'Hidden until you answer.' : (shown?.text ?? 'Not known yet.');
  evalBar.setAttribute('aria-label', `Evaluation: ${text}`);
  evalBar.title = secret ? 'Evaluation hidden until you answer' : `Evaluation: ${text}`;
}

function whatIfClick(square) {
  if (!whatIf) return false;
  const piece = chess.get(square);
  if (piece && piece.color !== playerColor) whatIf = { from: square, view: whatIfReport(chess.fen(), square) };
  else if (whatIf.from) whatIf.view = whatIfReport(chess.fen(), whatIf.from, square);
  renderCoach();
  return true;
}

function liveStatus() {
  const over = ended?.text ?? gameOverText(chess);
  if (loaded) return `${over ?? 'Game loaded for review.'} Press Play to start a game.`;
  if (over) return overHeadline();
  if (engineState === 'failed') return 'The engine could not start. Reload the page to try again.';
  return [turnStatus(), drawNote?.status, fiftyMoveNote(chess.fen())].filter(Boolean).join(' ');
}

function turnStatus() {
  if (botThinking) return engineState === 'loading' ? 'Loading the engine...' : 'Bot is thinking...';
  if (selfPlay && chess.turn() !== playerColor) {
    const side = COLOR_NAMES[chess.turn()];
    return chess.inCheck() ? `${side} is in check. Make ${side}'s move.` : `Make ${side}'s move.`;
  }
  const you = playerColor === 'w' ? 'White' : 'Black';
  return chess.inCheck() ? `You are in check. Your move (${you}).` : `Your move (${you}).`;
}

function reviewNote(history) {
  const move = history[viewPly - 1];
  const where = move ? `move ${move.before.split(' ')[5]} (${move.san})` : 'the starting position';
  return `Reviewing ${where}. Press the right arrow or End to return.`;
}

function renderMoves(current, total) {
  const history = chess.history({ verbose: true });
  movesEl.replaceChildren();
  let ply = 0;
  let active = null;
  for (const { number, white, black } of movePairs(chess)) {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('span'), { className: 'num', textContent: `${number}.` }));
    for (const san of [white, black]) {
      if (!san) {
        li.append(Object.assign(document.createElement('span'), { className: 'san', textContent: san === white ? '...' : '' }));
        continue;
      }
      const target = ++ply;
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'san', textContent: san });
      button.addEventListener('click', () => {
        goTo(reviewPly(target, total));
        // The sheet covers the board, so picking a move closes it to show the position.
        if (movesDialog.open) movesDialog.close();
      });
      const verdict = coachOn ? verdictAt(target, history) : null;
      if (verdict) {
        const label = verdict.label.toLowerCase();
        button.append(Object.assign(document.createElement('span'), { className: `verdict-mark ${label}`, textContent: VERDICT_MARKS[verdict.label], title: verdict.label }));
      }
      if (target === current) {
        button.classList.add('current');
        active = button;
      }
      li.append(button);
    }
    movesEl.append(li);
  }
  if (viewPly === null) movesEl.scrollTop = movesEl.scrollHeight;
  else active?.scrollIntoView({ block: 'nearest' });
}

function renderBar(bar, color, captured, balance, active) {
  const enemy = color === 'w' ? 'b' : 'w';
  const other = !loaded && color !== playerColor;
  const bot = other && !selfPlay;
  const persona = bot ? botPersona(gameLevel) : other ? SELF_PERSONA : null;
  const name = loaded ? loaded.names[color] : persona ? persona.name : 'You';
  const detail = bot ? persona.label : color === 'w' ? 'White' : 'Black';
  const avatar = bar.querySelector('.avatar');
  const who = persona ? (persona.level ?? SELF_PLAY) : 'person';
  if (avatar.dataset.who !== who) {
    avatar.dataset.who = who;
    avatar.innerHTML = persona ? `<svg class="bot-avatar" viewBox="0 0 48 48">${persona.avatar}</svg>` : personAvatar;
  }
  bar.querySelector('.player-name').replaceChildren(name, element('span', bot ? 'player-level level' : 'player-level', detail));
  bar.classList.toggle('active', active);
  bar.querySelector('.bar-thinking').hidden = !(bot && botThinking);
  const groups = captured[color].map(({ type, count }) => {
    const group = Object.assign(document.createElement('span'), { className: 'captured-group' });
    for (let i = 0; i < count; i++) group.append(pieceImage({ type, color: enemy }));
    return group;
  });
  const lead = color === 'w' ? balance : -balance;
  if (lead > 0) groups.push(Object.assign(document.createElement('span'), { className: 'lead', textContent: `+${lead}`, title: `Ahead by ${lead} in material` }));
  bar.querySelector('.captured').replaceChildren(...groups);
}

function update() {
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  const shown = pending?.after ?? positionAt(chess, ply);
  const last = pending?.move ?? history[ply - 1];
  board.update(
    preview
      ? previewBoard()
      : retry
        ? retryBoard()
        : {
          board: shown.board(),
          orientation,
          lastMove: last ? { from: last.from, to: last.to } : null,
          check: shown.inCheck() ? shown.findPiece({ type: 'k', color: shown.turn() })[0] : null,
        },
  );
  const note = viewPly === null ? [] : [Object.assign(document.createElement('span'), { className: 'review-note', textContent: reviewNote(history) })];
  statusEl.replaceChildren(liveStatus(), ...note);
  statusEl.classList.toggle('over', isOver());
  statusEl.classList.toggle('reviewing', viewPly !== null);
  takeBackButton.disabled = loaded !== null || ended !== null || preview !== null || retry !== null || !(selfPlay ? history.length : history.some((m) => m.color === playerColor));
  offerButton.hidden = selfPlay;
  offerButton.disabled = drawAsking || !canPlayerMove();
  resignButton.textContent = selfPlay ? 'End game' : 'Resign';
  resignButton.disabled = loaded !== null || isOver() || preview !== null;
  if (resignButton.disabled && resignDialog.open) resignDialog.close();
  renderPrompt();
  reviewButton.disabled = !history.length;
  $('nav-first').disabled = $('nav-back').disabled = preview ? preview.index === 0 : retry !== null || ply === 0;
  $('nav-forward').disabled = $('nav-last').disabled = preview ? preview.index === preview.moves.length : retry !== null || viewPly === null;
  renderPreview();
  renderMoves(ply, history.length);
  const captured = capturedPieces(pending ? [...history, pending.move] : history.slice(0, ply));
  const balance = materialBalance(shown.board());
  const toMove = isOver() && viewPly === null ? null : shown.turn();
  renderBar(bottomBar, orientation, captured, balance, toMove === orientation);
  renderBar(topBar, orientation === 'w' ? 'b' : 'w', captured, balance, toMove !== null && toMove !== orientation);
  renderPending();
  renderReport();
  renderEval();
  renderGameOver();
  renderGameBar();
  const checkFen = shown.inCheck() && !shown.isCheckmate() ? shown.fen() : null;
  if (checkFen && checkFen !== toastFen) showToast('Check');
  toastFen = checkFen;
}

function showToast(text) {
  clearTimeout(toastTimer);
  toastEl.textContent = text;
  toastEl.classList.remove('show');
  // Restarts the entrance animation when a second check follows quickly.
  void toastEl.offsetWidth;
  toastEl.classList.add('show');
  toastEl.classList.toggle('still', reducedMotion());
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    toastEl.textContent = '';
  }, TOAST_MS);
}

function overHeadline() {
  if (chess.isCheckmate() && !selfPlay) return chess.turn() === playerColor ? `Checkmate. ${botPersona(gameLevel).name} wins.` : 'Checkmate. You win.';
  return ended?.text ?? gameOverText(chess);
}

function renderGameOver() {
  const show = isOver() && viewPly === null && !loaded && !overDismissed && homeEl.hidden;
  gameOverEl.hidden = !show;
  if (!show) return;
  $('game-over-title').textContent = overHeadline();
  $('game-over-stats').textContent = overStats();
}

function overStats() {
  const report = currentReport();
  const moves = Math.ceil(chess.history().length / 2);
  const stats = [`${moves} ${moves === 1 ? 'move' : 'moves'}`];
  if (report.accuracy !== null) stats.push(`Accuracy ${report.accuracy}%`);
  else if (report.total && engineState !== 'failed') stats.push('Accuracy: analysing...');
  return stats.join(' \u00b7 ');
}

function dismissGameOver() {
  overDismissed = true;
  gameOverEl.hidden = true;
}

function renderPrompt() {
  const show = prompt === 'offer' && !isOver() && !loaded;
  promptEl.hidden = !show;
  if (!show) return;
  const persona = botPersona(gameLevel);
  const avatar = element('span', 'offer-avatar');
  avatar.setAttribute('aria-hidden', 'true');
  avatar.innerHTML = `<svg class="bot-avatar" viewBox="0 0 48 48">${persona.avatar}</svg>`;
  const accept = element('button', 'secondary small', 'Accept draw');
  const decline = element('button', 'ghost small', 'Decline');
  accept.type = decline.type = 'button';
  accept.addEventListener('click', () => endGame('1/2-1/2', 'Draw by agreement.'));
  decline.addEventListener('click', () => {
    prompt = null;
    renderPrompt();
  });
  const buttons = element('div', 'offer-buttons');
  buttons.append(accept, decline);
  const body = element('div', 'offer-body');
  body.append(element('p', 'offer-text', `${persona.name} offers a draw.`), buttons);
  promptEl.replaceChildren(avatar, body);
}

function endGame(result, text) {
  cancelBot();
  cancelPending();
  ended = { result, text };
  prompt = null;
  drawNote = null;
  viewPly = null;
  update();
  refreshCoach();
  gameEnded();
}

// The bot judges the offer by the latest real-position search, or a short one of its own.
async function offerDraw() {
  if (drawAsking || !canPlayerMove()) return;
  const fen = chess.fen();
  drawAsking = true;
  drawNote = { status: 'You offer a draw. The bot is thinking...' };
  update();
  let lines = positionLines.get(fen);
  try {
    lines ??= await engine.analyse(fen, CHECK_SEARCH);
  } catch {
    lines = null;
  }
  drawAsking = false;
  if (chess.fen() !== fen || isOver() || loaded) {
    update();
    return;
  }
  const reply = drawOfferReply(fen, lines?.length ? -lineValue(lines[0]) : null);
  if (reply.accepted) {
    endGame('1/2-1/2', 'Draw by agreement.');
    return;
  }
  drawNote = { status: 'The bot declines your draw offer.', coach: reply.reason };
  update();
  renderCoach();
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const today = () => new Date().toISOString().slice(0, 10).replaceAll('-', '.');
const element = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

function gameEnded() {
  if (loaded || !isOver()) return;
  saveCurrentGame();
  // The stacked layout keeps the strip with the result and its Review game button in sight instead.
  openReport(!stackedLayout.matches);
}

function saveCurrentGame() {
  gameRecord = liveRecord({
    chess,
    color: playerColor,
    levelId: gameLevel,
    selfPlay,
    // End game in self-play is the only end with the result *; leaveGame saves before it marks the game ended.
    ended: ended?.result === '*',
    result: ended?.result ?? gameResult(chess),
    id: gameRecord?.id ?? newId(),
    date: gameRecord?.date ?? new Date().toISOString(),
    opening: openingOf(openingTable(), chess.history({ verbose: true }).map((m) => m.after))?.name ?? null,
    day: today(),
  });
  saveGame(gameRecord);
}

// Keeps a game the player has moved in as unfinished, however it is left.
function saveUnfinished() {
  if (loaded || isOver() || !chess.history({ verbose: true }).slice(startPly).some((m) => m.color === playerColor)) return;
  saveCurrentGame();
}

// A game with a move of the player's is saved as the unfinished game, which Home offers to resume. Marking
// the one in memory ended stops the bot, a draw offer and any search from carrying on behind Home.
function leaveGame() {
  if (!loaded && !isOver()) {
    saveUnfinished();
    ended = { result: '*', text: 'You left this game.' };
  }
  cancelBot();
  cancelPending();
  preview = null;
  guide = null;
  retry = null;
  retryToken++;
  coachToken++;
  verdictToken++;
  reportToken++;
  reportProgress = null;
  engine.stop();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  showHome();
}

function reportEntries() {
  const entries = [];
  const history = chess.history({ verbose: true });
  history.forEach((move, i) => {
    if (move.color !== playerColor) return;
    const cached = verdictCache.get(i + 1);
    const fresh = cached?.key === move.before + move.lan;
    entries.push({
      ply: i + 1,
      number: Number(move.before.split(' ')[5]),
      color: move.color,
      san: move.san,
      fen: move.before,
      uci: toUci(move),
      verdict: fresh ? cached.verdict : null,
      best: fresh ? cached.best : null,
      own: fresh ? cached.own : null,
      repeats: makesThreefold(positionFens(history, i), move.after),
      phase: phaseOf(move.before),
    });
  });
  return entries;
}

function currentReport() {
  return reviewGame(reportEntries());
}

function openReport(show = true) {
  reportOpen = true;
  if (show) selectTab('review');
  renderReport();
  analyseGame();
}

// Fills in the verdicts the live game did not compute, one move at a time through the engine queue.
// The player's moves come first, so the accuracy is ready and saved before the opponent's moves are done.
async function analyseGame() {
  const token = ++reportToken;
  const cancelled = () => token !== reportToken;
  const history = chess.history({ verbose: true });
  const mine = history.flatMap((m, i) => (m.color === playerColor ? [i + 1] : []));
  // Their moves wait until the game is over, so the review never slows down the bot in a live game.
  const theirs = loaded || isOver() ? history.flatMap((m, i) => (m.color !== playerColor ? [i + 1] : [])) : [];
  const plies = [...mine, ...theirs];
  try {
    await engine.ready;
    for (const [i, ply] of plies.entries()) {
      if (cancelled()) return;
      if (i === mine.length) saveAnalysis();
      const move = history[ply - 1];
      // Their step names the player's best answer; the search for the player's next move has usually found it already.
      const reply = move.color !== playerColor && !positionLines.has(move.after) && !new Chess(move.after).isGameOver();
      if (verdictAt(ply, history) && !reply) continue;
      reportProgress = `Analysing move ${i + 1} of ${plies.length}...`;
      renderReport();
      reportJob = token;
      try {
        if (!verdictAt(ply, history)) await analyseMove(move, ply, cancelled);
        if (reply && !cancelled()) await linesAt(move.after, cancelled);
      } catch {
        // A search that crashed the engine leaves this move without a verdict; the rest are still analysed.
      } finally {
        if (reportJob === token) reportJob = null;
      }
      if (!cancelled()) update();
    }
  } catch {
    if (cancelled()) return;
    reportProgress = 'The engine is not available, so the moves could not be analysed.';
    renderReport();
    return;
  }
  if (cancelled()) return;
  reportProgress = null;
  saveAnalysis();
  update();
}

// Only a game saved without accuracy (left, imported or closed before its review finished) gets the results.
function saveAnalysis() {
  if (!gameRecord || gameRecord.accuracy != null || !(loaded || isOver())) return;
  const report = currentReport();
  const analysis = { counts: report.counts, accuracy: report.accuracy, categories: report.moments.map((m) => m.category) };
  gameRecord = { ...gameRecord, ...analysis };
  updateGame(gameRecord.id, analysis);
}

function renderReport() {
  $('tab-review').hidden = !reportOpen;
  if (!reportOpen) {
    if (activeTab === 'review') selectTab('coach');
    return;
  }
  const entries = reportEntries();
  const report = reviewGame(entries);
  const history = chess.history({ verbose: true });
  const nodes = [];
  reviewMarks = { arrows: [], marks: [] };
  if (reportProgress) nodes.push(paragraph({ text: reportProgress, kind: 'note' }));
  if (retry) nodes.push(retryCard(history));
  else if (guide) nodes.push(guideCard(report, history));
  else nodes.push(reviewSummary(report, entries, history));
  nodes.push(evalGraph(report, history));
  if (!guide && !retry) nodes.push(...keyMoments(report));
  // The panel is rebuilt on every update, so keyboard focus moves to the rebuilt control with the same key.
  const focused = reportBody.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  reportBody.replaceChildren(...nodes);
  if (focused) focusReport(focused);
  drawArrows();
}

function keyMoments(report) {
  const nodes = [];
  const counts = element('div', 'report-counts');
  for (const label of LABELS) {
    const count = element('span', `count verdict-mark ${label.toLowerCase()}`, `${label} `);
    count.append(element('strong', '', String(report.counts[label])));
    counts.append(count);
  }
  nodes.push(counts, paragraph({ text: 'Key moments', kind: 'heading' }));
  if (!report.moments.length) {
    nodes.push(paragraph({ text: reportProgress || report.analysed < report.total ? 'None found so far.' : 'No mistakes or missed chances. Well played.', kind: 'note' }));
  }
  const list = element('ol', 'moments');
  for (const m of report.moments) {
    const button = element('button', 'moment');
    button.type = 'button';
    button.append(
      element('span', 'moment-move', m.move),
      element('span', `moment-label verdict-mark ${m.label.toLowerCase()}`, m.missed ? `${m.label}, missed win` : m.label),
      element('span', 'moment-reason', m.reason),
    );
    button.addEventListener('click', () => {
      goTo(reviewPly(m.ply, chess.history().length));
      selectTab('coach');
    });
    const item = element('li', '');
    item.append(button);
    list.append(item);
  }
  if (report.moments.length) nodes.push(list);
  return nodes;
}

function focusReport(key) {
  reportBody.querySelector(`[data-focus="${key}"]`)?.focus();
}

function actionButton(text, key, onClick, className = '') {
  const button = element('button', className, text);
  button.type = 'button';
  button.dataset.focus = key;
  button.addEventListener('click', onClick);
  return button;
}

function bookText(history) {
  const table = openingTable();
  if (!table || !history.length) return null;
  const end = bookPlies(table, history.map((m) => m.after));
  const left = history[end];
  if (!left) return 'Every move of this game was a known opening move.';
  const who = left.color === playerColor ? 'You were' : 'They were';
  const known = end ? `Known opening moves until ${moveLabel(history[end - 1])}. ` : '';
  return `${known}${who} the first to leave them, with ${moveLabel(left)}.`;
}

function reviewSummary(report, entries, history) {
  const box = card('review-summary', 'Summary');
  box.append(paragraph({ text: report.accuracy === null ? 'Accuracy: not known yet' : `Accuracy: ${report.accuracy}%`, kind: 'accuracy' }));
  const opening = openingOf(openingTable(), history.map((m) => m.after));
  if (opening) box.append(paragraph({ text: `Opening: ${opening.name}`, kind: 'report-opening' }));
  const book = bookText(history);
  if (book) box.append(paragraph({ text: book, kind: '' }));
  const phases = phaseStats(entries);
  if (phases.length) {
    const list = element('ul', 'phase-list');
    for (const stat of phases) list.append(element('li', '', phaseText(stat)));
    box.append(element('h4', 'summary-heading', 'How each phase went'), list);
  }
  box.append(element('h4', 'summary-heading', 'Main lessons'));
  const lessons = gameLessons(report.moments);
  if (!lessons.length) {
    box.append(paragraph({ text: reportProgress || report.analysed < report.total ? 'None found so far.' : 'No mistakes to learn from in this game. Well played.', kind: 'note' }));
  }
  const list = element('ol', 'game-lessons');
  for (const { category, moves, lesson } of lessons) {
    const item = element('li', '');
    item.append(element('strong', '', category), element('span', 'lesson-moves', ` (${moves.join(', ')})`), element('span', 'lesson', lesson));
    list.append(item);
  }
  if (lessons.length) box.append(list);
  const actions = element('div', 'review-actions');
  actions.append(actionButton('Start guided review', 'guide-start', () => startGuide(false), 'primary'));
  if (report.moments.length) actions.append(actionButton('Practise your mistakes', 'guide-practise', () => startGuide(true)));
  if (canPlayFromHere(history)) actions.append(playHereButton());
  box.append(actions);
  return box;
}

function evalGraph(report, history) {
  const total = history.length;
  const current = viewPly ?? total;
  const sign = playerColor === 'w' ? 1 : -1;
  const white = Array.from({ length: total + 1 }, (_, ply) => scoreAt(ply, history));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'graph-svg');
  drawGraph(
    svg,
    white.map((score) => (score == null ? null : sign * score)),
    report.moments.map((m) => ({ ply: m.ply, tone: m.label.toLowerCase() })),
    current,
  );
  svg.dataset.focus = 'graph';
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'slider');
  svg.setAttribute('aria-label', 'Evaluation graph. Above the middle line you are better, below it they are. Click or use the arrow keys to move through the game.');
  svg.setAttribute('aria-valuemin', '0');
  svg.setAttribute('aria-valuemax', String(total));
  svg.setAttribute('aria-valuenow', String(current));
  const shown = current ? `After ${moveLabel(history[current - 1])}` : 'Start position';
  svg.setAttribute('aria-valuetext', `${shown}: ${evalDisplay(white[current])?.text ?? 'not analysed yet.'}`);
  svg.addEventListener('click', (e) => {
    const rect = svg.getBoundingClientRect();
    goTo(reviewPly(plyAt(((e.clientX - rect.left) / rect.width) * GRAPH.width, total), total));
  });
  const figure = element('figure', 'graph');
  figure.append(svg, element('figcaption', 'graph-caption', 'Above the line: you are better. Below it: they are. Dots mark your mistakes.'));
  return figure;
}

function stepAt(ply, history, report) {
  const move = history[ply - 1];
  const cached = verdictCache.get(ply);
  const table = openingTable();
  return walkStep({
    move,
    mine: move.color === playerColor,
    book: table ? ply <= bookPlies(table, history.map((m) => m.after)) : false,
    analysis: cached?.key === move.before + move.lan ? cached : null,
    moment: report.moments.find((m) => m.ply === ply) ?? null,
    reply: positionLines.get(move.after)?.[0] ?? null,
    next: history[ply] ? toUci(history[ply]) : null,
  });
}

function stepCard(step, ply, mine) {
  const box = card(`verdict-card step-card ${step.tone ?? 'pending'}`);
  const badge = element('div', 'verdict-badge');
  if (step.label) {
    const icon = element('span', 'verdict-icon', step.tone === 'book' ? BOOK_ICON : VERDICT_ICONS[LABELS.find((l) => l.toLowerCase() === step.tone)]);
    icon.setAttribute('aria-hidden', 'true');
    badge.append(icon, element('strong', 'verdict-label', step.label));
  }
  badge.append(element('span', 'verdict-move', step.title));
  box.append(badge);
  if (!step.label) {
    let text = 'This move is not analysed yet. It fills in when the analysis reaches it.';
    if (!mine && !(loaded || isOver())) text = 'Their moves are analysed once the game is over.';
    else if (engineState === 'failed') text = 'This move could not be analysed.';
    box.append(paragraph({ text, kind: 'note' }));
  }
  for (const text of step.lines) box.append(element('p', 'verdict-reason', text));
  const actions = element('div', 'review-actions');
  if (step.better) {
    const { fen, san, line } = step.better;
    actions.append(actionButton('Show on board', 'step-show', () => startPreview({ fen, san, line })));
  }
  if (step.retry) actions.append(actionButton('Find a better move', 'step-retry', () => startRetry(ply), 'primary'));
  if (actions.children.length) box.append(actions);
  return box;
}

function guideStops(report, total) {
  return guide.mistakes ? report.moments.map((m) => m.ply) : Array.from({ length: total + 1 }, (_, ply) => ply);
}

function guideCard(report, history) {
  const total = history.length;
  const ply = viewPly ?? total;
  const stops = guideStops(report, total);
  const index = stops.indexOf(ply);
  const box = element('section', 'guide');
  const head = element('div', 'guide-head');
  const where = guide.mistakes && index >= 0 ? `Mistake ${index + 1} of ${stops.length}` : `Move ${ply} of ${total}`;
  head.append(element('h3', 'card-title', guide.mistakes ? 'Practise your mistakes' : 'Guided review'), element('span', 'guide-where', where));
  box.append(head);
  const move = history[ply - 1];
  if (move) {
    const step = stepAt(ply, history, report);
    box.append(stepCard(step, ply, move.color === playerColor));
    const uci = step.better?.line.move;
    if (uci) reviewMarks.arrows = [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'green' }];
  } else {
    box.append(paragraph({ text: 'The starting position. Press Next to see the first move.', kind: 'note' }));
  }
  const nav = element('div', 'guide-nav');
  const back = actionButton('Back', 'guide-back', () => guideStep(-1));
  const next = actionButton('Next', 'guide-next', () => guideStep(1), 'primary');
  back.disabled = !stops.some((p) => p < ply);
  next.disabled = !stops.some((p) => p > ply);
  nav.append(back, next, actionButton('End guided review', 'guide-end', stopGuide, 'chip'));
  box.append(nav);
  if (canPlayFromHere(history)) {
    const actions = element('div', 'review-actions');
    actions.append(playHereButton());
    box.append(actions);
  }
  return box;
}

function canPlayFromHere(history) {
  return (loaded !== null || isOver()) && !preview && !retry && !positionAt(chess, viewPly ?? history.length).isGameOver();
}

function playHereButton() {
  const button = actionButton('Play from here', 'play-here', playFromHere, 'secondary');
  button.title = 'Start a self-play game from the position on the board';
  return button;
}

// A new self-play game from the reviewed position, with the moves before it as its history.
function playFromHere() {
  const ply = viewPly ?? chess.history().length;
  const next = gameUntil(chess, ply);
  const color = playerColor;
  const start = () => {
    showGame();
    selfPlay = true;
    resetGame(next, color);
    startPly = ply;
  };
  const unfinished = resumableGame(loadGames());
  if (unfinished) askUnfinished(unfinished, start);
  else start();
}

function startGuide(mistakes) {
  const total = chess.history().length;
  const first = mistakes ? currentReport().moments[0]?.ply : 1;
  if (first == null || preview || retry) return;
  guide = { mistakes };
  goTo(reviewPly(first, total));
  renderReport();
  focusReport('guide-next');
}

function stopGuide() {
  guide = null;
  renderReport();
  focusReport('guide-start');
}

function guideStep(direction) {
  const total = chess.history().length;
  const ply = viewPly ?? total;
  const stops = guideStops(currentReport(), total);
  const target = direction > 0 ? stops.find((p) => p > ply) : stops.findLast((p) => p < ply);
  if (target != null) goTo(reviewPly(target, total));
}

function startRetry(ply) {
  const move = chess.history({ verbose: true })[ply - 1];
  if (!move || preview || pending) return;
  retryToken++;
  whatIf = null;
  retry = { ply, fen: move.before, misses: 0, tried: null, lines: null, own: null, result: null, checking: false };
  update();
  renderCoach();
  focusReport('retry-back');
}

function stopRetry() {
  if (!retry) return;
  retryToken++;
  retry = null;
  update();
  renderCoach();
  focusReport('step-retry');
}

// Judged like a verdict, against the real position's lines, which nothing here writes back to the caches.
async function tryRetry(move) {
  if (!retryOpen()) return;
  let tried;
  try {
    tried = new Chess(retry.fen).move(move);
  } catch {
    update();
    return;
  }
  const token = ++retryToken;
  const cancelled = () => token !== retryToken;
  const { fen, ply } = retry;
  const uci = toUci(tried);
  retry = { ...retry, tried, result: null, checking: true };
  update();
  try {
    const lines = positionLines.get(fen) ?? (await engine.analyse(fen, { ...COACH_SEARCH, cancelled }));
    const own = lines.find((l) => l.move === uci) ?? (lines.length && !cancelled() ? (await engine.analyse(fen, { ...MOVE_SEARCH, moves: [uci], cancelled }))[0] : null);
    if (cancelled()) return;
    if (!lines.length || !own) throw new Error('No engine line for the move');
    const repeats = makesThreefold(positionFens(chess.history({ verbose: true }), ply - 1), tried.after);
    const result = judgeRetry(fen, uci, lines, own, repeats);
    retry = { ...retry, lines, own, result, checking: false, misses: retry.misses + (result.ok ? 0 : 1) };
  } catch {
    if (cancelled()) return;
    retry = { ...retry, tried: null, checking: false, result: { ok: false, text: 'The engine could not check this move. Try again.' } };
  }
  update();
}

function retryCard(history) {
  const move = history[retry.ply - 1];
  const box = card('retry-card', 'Find a better move');
  const side = playerColor === 'w' ? 'White' : 'Black';
  box.append(element('p', '', `You played ${moveLabel(move)} here. Find a better move for ${side} on the board.`));
  const best = retry.lines?.[0];
  const solved = retry.result?.ok;
  const revealed = !solved && best && retry.misses >= RETRY_TRIES;
  if (retry.checking) box.append(paragraph({ text: 'Checking your move...', kind: 'note' }));
  if (retry.result) box.append(element('p', solved ? 'retry-ok' : 'retry-miss', retry.result.text));
  if (revealed) {
    box.append(element('p', 'retry-answer', bestText(retry.fen, best, 'was the best move')));
    reviewMarks.arrows = [{ from: best.move.slice(0, 2), to: best.move.slice(2, 4), color: 'green' }];
  } else if (!solved && !retry.checking) {
    const hint = best && retry.misses ? retryHint(retry.fen, best, retry.misses) : null;
    if (hint) box.append(element('p', 'retry-hint', `Hint: ${hint.text}`));
    if (hint?.mark) reviewMarks.marks = [{ square: hint.mark, color: 'blue' }];
    box.append(paragraph({ text: `Try ${retry.misses + 1} of ${RETRY_TRIES}.`, kind: 'note' }));
  }
  if (retry.tried && retry.result && !solved) reviewMarks.arrows.push({ from: retry.tried.from, to: retry.tried.to, color: 'orange' });
  const actions = element('div', 'review-actions');
  const shown = solved ? { line: retry.own, san: retry.tried.san } : revealed ? { line: best, san: lineMoves(retry.fen, [best.move], 1)[0]?.san ?? best.move } : null;
  if (shown) actions.append(actionButton('Show on board', 'retry-show', () => startPreview({ fen: retry.fen, ...shown })));
  actions.append(actionButton('Back to review', 'retry-back', stopRetry, solved || revealed ? 'primary' : ''));
  box.append(actions);
  return box;
}

function loadGame(parsed, color, record) {
  selfPlay = false;
  resetGame(parsed.chess, color, playerNames(parsed.headers));
  gameRecord = record;
  openReport();
}

function renderGames(confirmId = null, error = '') {
  const games = loadGames();
  const failed = error ? [element('p', 'modal-error', error)] : [];
  if (!games.length) {
    const empty = element('div', 'empty-state');
    const play = element('button', 'primary large', 'Play your first game');
    play.type = 'button';
    play.addEventListener('click', goPlay);
    empty.append(element('h3', '', 'No games yet'), element('p', '', 'Finished, unfinished and imported games appear here.'), play);
    $('games-body').replaceChildren(...failed, empty);
    return;
  }
  const resumable = resumableGame(games);
  const counted = statGames(games);
  const stats = progressStats(counted);
  const top = topMistakes(counted);
  const counts = { all: games.length, won: 0, lost: 0, draw: 0, unfinished: 0 };
  for (const game of games) counts[resultKey(game)]++;
  const tiles = element('dl', 'stat-row');
  tiles.append(
    statTile('Games', String(counted.length)),
    statTile('Won', String(counted.filter((g) => resultKey(g) === 'won').length)),
    stats.accuracy === null ? statTile('Avg accuracy', 'None yet', 'pending') : statTile('Avg accuracy', `${stats.accuracy}%`),
    top.length ? statTile('Top mistake', top[0].category, 'text') : statTile('Top mistake', 'None yet', 'pending'),
  );
  const nodes = [tiles, ...failed];
  if (top.length) {
    const details = element('details', 'common');
    details.append(element('summary', '', 'Most common mistakes'));
    const common = element('ol', 'common-mistakes');
    for (const { category, count, lesson } of top) {
      const item = element('li', '');
      item.append(element('strong', '', `${category} (${count})`), element('span', 'lesson', lesson));
      common.append(item);
    }
    details.append(common);
    nodes.push(details);
  }
  const filters = element('div', 'filter-chips');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Show games');
  for (const [key, label] of Object.entries(GAME_FILTERS)) {
    const chip = element('button', 'filter-chip', label);
    chip.type = 'button';
    chip.dataset.filter = key;
    chip.setAttribute('aria-pressed', String(key === gamesFilter));
    chip.append(element('span', 'filter-count', String(counts[key])));
    chip.addEventListener('click', () => {
      gamesFilter = key;
      renderGames();
      $('games-body').querySelector(`[data-filter="${key}"]`).focus();
    });
    filters.append(chip);
  }
  nodes.push(filters);
  const pinned = resumable && (gamesFilter === 'all' || gamesFilter === 'unfinished');
  if (pinned) nodes.push(gameGroup('In progress', [resumable], resumable, confirmId));
  const groups = new Map();
  for (const game of games) {
    if (game.id === resumable?.id || (gamesFilter !== 'all' && resultKey(game) !== gamesFilter)) continue;
    const { group } = dateGroup(game.date);
    groups.set(group, [...(groups.get(group) ?? []), game]);
  }
  for (const [group, list] of groups) nodes.push(gameGroup(group, list, resumable, confirmId));
  if (!pinned && !groups.size) {
    const empty = element('div', 'empty-state compact');
    const all = element('button', 'secondary', 'Show all games');
    all.type = 'button';
    all.addEventListener('click', () => {
      gamesFilter = 'all';
      renderGames();
      $('games-body').querySelector('[data-filter="all"]').focus();
    });
    empty.append(element('p', '', NO_GAMES[gamesFilter]), all);
    nodes.push(empty);
  }
  $('games-body').replaceChildren(...nodes);
  if (confirmId) $('games-body').querySelector('.confirm .keep')?.focus();
}

function gameGroup(title, games, resumable, confirmId) {
  const section = element('section', 'game-group');
  const list = element('ul', 'game-list');
  for (const game of games) list.append(gameRow(game, resumable, confirmId === game.id));
  section.append(element('h3', 'list-label', title), list);
  return section;
}

function gameRow(game, resumable, confirming) {
  const imported = game.source === 'Imported';
  const self = isSelfPlay(game);
  const level = imported || self ? null : levelIdOf(game);
  const persona = self ? SELF_PERSONA : level ? botPersona(level) : null;
  const live = resumable?.id === game.id;
  const result = resultFor(game.result, game.color);
  const item = element('li', `game-row ${live ? 'progress' : result.toLowerCase()}`);
  if (confirming) item.classList.add('confirming');
  const avatar = element('span', 'game-avatar');
  avatar.setAttribute('aria-hidden', 'true');
  avatar.innerHTML = persona ? `<svg class="bot-avatar" viewBox="0 0 48 48">${persona.avatar}</svg>` : personAvatar;
  const title = element('p', 'game-title');
  title.append(element('strong', 'game-name', opponentName(game)));
  if (imported || persona) title.append(element('span', 'level-pill', imported ? 'Imported' : persona.label));
  const meta = element('p', 'game-meta');
  meta.append(element('span', 'game-result', live ? 'In progress' : result), ` · ${self ? 'Coached as' : 'You:'} ${game.color === 'b' ? 'Black' : 'White'}`);
  const opening = game.opening ?? savedOpening(game);
  if (opening) meta.append(` · ${opening}`);
  meta.title = meta.textContent;
  const main = element('div', 'game-main');
  main.append(title, meta);
  const accuracy = element('p', 'game-acc');
  if (game.accuracy == null) accuracy.append(element('span', 'acc-none', 'Not analysed'));
  else accuracy.append(element('span', `acc-dot ${accuracyTone(game.accuracy)}`), element('strong', '', `${game.accuracy}%`), element('span', 'acc-label', 'accuracy'));
  const when = element('time', 'game-time', dateGroup(game.date).label);
  when.dateTime = String(game.date ?? '');
  const actions = element('div', 'game-actions');
  if (confirming) {
    const yes = element('button', 'danger small', 'Delete');
    const no = element('button', 'secondary small keep', 'Keep');
    yes.type = no.type = 'button';
    yes.addEventListener('click', () => {
      deleteGame(game.id);
      renderGames();
      $('games-title').focus();
    });
    no.addEventListener('click', () => {
      renderGames();
      $('games-body').querySelector(`[data-game="${CSS.escape(game.id)}"] [data-focus="delete"]`)?.focus();
    });
    const confirm = element('div', 'confirm');
    confirm.append(element('span', '', 'Delete this game?'), yes, no);
    actions.append(confirm);
  } else {
    if (live) actions.append(actionButton('Resume', 'resume', () => resumeGame(game), 'primary small'));
    actions.append(actionButton('Review', 'review', () => reviewSaved(game), 'secondary small'));
    const remove = actionButton('', 'delete', () => renderGames(game.id), 'icon-btn small');
    remove.setAttribute('aria-label', 'Delete game');
    remove.title = 'Delete game';
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>';
    actions.append(remove);
  }
  item.dataset.game = game.id;
  item.append(avatar, main, accuracy, when, actions);
  // The row is a larger click target for the mouse; keyboard users reach the same action through its buttons.
  item.addEventListener('click', (e) => {
    if (confirming || e.target.closest('button')) return;
    if (live) resumeGame(game);
    else reviewSaved(game);
  });
  return item;
}

const resultKey = (game) => resultFor(game.result, game.color).toLowerCase();
const accuracyTone = (accuracy) => (accuracy >= 80 ? 'high' : accuracy >= 60 ? 'mid' : 'low');

function reviewSaved(game) {
  const parsed = parsePgn(String(game.pgn ?? ''));
  if (parsed.error) {
    renderGames(null, `This game could not be opened. ${parsed.error}`);
    return;
  }
  showGame();
  loadGame(parsed, game.color === 'b' ? 'b' : 'w', game);
}

function resumeGame(game) {
  const restored = restoreGame(game, chosen('level'));
  if (!restored) {
    showHome();
    return;
  }
  showGame();
  gameLevel = restored.levelId;
  selfPlay = restored.selfPlay;
  resetGame(restored.chess, restored.color);
  gameRecord = selfPlay ? { ...game } : { ...game, level: restored.levelId };
}

// Games saved before opening names existed get theirs from the PGN, once the names are loaded.
function savedOpening(game) {
  if (!openingTable()) return null;
  const parsed = parsePgn(String(game.pgn ?? ''));
  return parsed.error ? null : (openingOf(openingTable(), parsed.chess.history({ verbose: true }).map((m) => m.after))?.name ?? null);
}

function selectTab(name) {
  activeTab = name;
  for (const [tab, panel] of Object.entries(TAB_PANELS)) {
    $(`tab-${tab}`).setAttribute('aria-selected', String(tab === name));
    $(panel).hidden = tab !== name;
  }
  // The list could not scroll while its tab was hidden.
  if (name === 'moves') {
    const current = movesEl.querySelector('.current');
    if (viewPly !== null && current) current.scrollIntoView({ block: 'nearest' });
    else movesEl.scrollTop = movesEl.scrollHeight;
  }
  drawArrows();
}

function setMenu(open) {
  moreMenu.hidden = !open;
  moreButton.setAttribute('aria-expanded', String(open));
  // Items only the stacked layout shows are skipped while they are hidden.
  if (open) [...moreMenu.querySelectorAll('button:not(:disabled), input')].find((el) => el.getClientRects().length)?.focus();
}

// The stacked layout shows Undo and More in its top bar; the toolbar moves there so the menu stays one element.
function placeToolbar() {
  if (stackedLayout.matches) gameBar.append(toolbarEl);
  else panelEl.prepend(toolbarEl);
}

function renderGameBar() {
  const history = chess.history({ verbose: true });
  $('game-title').textContent = loaded ? 'Game review' : selfPlay ? 'Self-play' : `vs ${botPersona(gameLevel).name}`;
  const opening = openingOf(openingTable(), history.slice(0, viewPly ?? history.length).map((m) => m.after));
  $('game-opening').textContent = opening?.name ?? '';
  $('game-opening').hidden = !opening;
}

// A full-screen sheet in the stacked layout; the move list and its buttons move into it while it is open.
function openMoves() {
  $('moves-dialog-body').append(movesEl, navEl);
  movesDialog.showModal();
  const current = movesEl.querySelector('.current');
  if (viewPly !== null && current) current.scrollIntoView({ block: 'nearest' });
  else movesEl.scrollTop = movesEl.scrollHeight;
}

function showReview() {
  dismissGameOver();
  if (reportOpen) selectTab('review');
  else openReport();
  // The tabs are hidden in the stacked layout, so focus goes to the review itself.
  $(stackedLayout.matches ? 'report' : 'tab-review').focus();
}

function flipBoard() {
  orientation = orientation === 'w' ? 'b' : 'w';
  update();
}

function toggleWhatIf() {
  if (viewPly !== null) return;
  whatIf = whatIf ? null : { from: null, view: whatIfReport(chess.fen(), null) };
  update();
  renderCoach();
}

function statTile(label, value, valueClass = '') {
  const tile = element('div', 'stat-tile');
  tile.append(element('dt', '', label), element('dd', valueClass, value));
  return tile;
}

// First-time players see the steps on Home; everyone else opens them in a dialog.
function renderProgress(all) {
  const games = statGames(all);
  const stats = progressStats(games);
  // Until a game is finished there is nothing to show as progress, so the column keeps teaching instead.
  const firstTime = !stats.recent.length;
  $('progress').hidden = firstTime;
  $('how').hidden = !firstTime;
  if (firstTime) {
    $('how').insertBefore(howSteps, $('how-import').parentElement);
    return;
  }
  const numbers = element('dl', 'stat-row');
  numbers.append(
    statTile('Games', String(stats.played)),
    statTile('Wins', String(games.filter((g) => resultKey(g) === 'won').length)),
    stats.accuracy === null ? statTile('Avg accuracy', 'None yet', 'pending') : statTile('Avg accuracy', `${stats.accuracy}%`),
  );
  const recent = element('ol', 'recent-results');
  recent.setAttribute('aria-label', 'Last results, newest first');
  for (const result of stats.recent) {
    const chip = element('li', `result-chip ${result.toLowerCase()}`, RESULT_CHIPS[result]);
    chip.title = result;
    chip.setAttribute('aria-label', result);
    recent.append(chip);
  }
  const results = element('div', 'recent');
  results.append(element('span', 'section-label', `Last ${stats.recent.length === 1 ? 'result' : `${stats.recent.length}`}`), recent);
  const top = element('div', 'top-mistake');
  top.append(element('span', 'section-label', 'Your top mistake'));
  if (stats.common) top.append(element('strong', '', stats.common.category), element('p', 'lesson', stats.common.lesson));
  else top.append(element('p', 'pending', stats.analysed ? 'No mistakes in your reviewed games so far.' : 'Finish and review a game to see your top mistake.'));
  $('progress-body').replaceChildren(numbers, results, top);
}

function useHeroBoard(shows) {
  if (heroShows !== shows) {
    heroShows = shows;
    $('hero-board').replaceChildren();
    heroBoard = createBoard($('hero-board'), { getMoves: () => [], onMove: () => {} });
  }
  return heroBoard;
}

// The resumable game's position, or the Opera Game playing out when there is none.
function renderHero(game) {
  const restored = game ? restoreGame(game, chosen('level')) : null;
  $('hero').classList.toggle('resume', Boolean(restored));
  $('continue').hidden = $('continue-resume').hidden = $('continue-points').hidden = !restored;
  $('hero-pitch').hidden = $('hero-caption').hidden = $('hero-points').hidden = Boolean(restored);
  if (!restored) {
    startDemo();
    return;
  }
  stopDemo();
  const persona = restored.selfPlay ? SELF_PERSONA : botPersona(restored.levelId);
  $('continue-avatar').innerHTML = persona.avatar;
  $('continue-name').textContent = persona.name;
  $('continue-level').textContent = persona.label;
  $('continue-text').textContent = `${restored.selfPlay ? 'Coached as' : 'You play'} ${COLOR_NAMES[restored.color]} · Move ${moveNumber(game)}`;
  const opening = game.opening ?? savedOpening(game);
  $('continue-opening').textContent = opening ?? '';
  $('continue-opening').title = opening ?? '';
  $('continue-opening').hidden = !opening;
  const position = restored.chess;
  const last = position.history({ verbose: true }).at(-1);
  const played = position.history().length;
  const points = [restored.selfPlay ? `${COLOR_NAMES[position.turn()]} to move` : position.turn() === restored.color ? 'Your turn' : "The bot's turn"];
  if (last) points.push(`Last move: ${Math.ceil(played / 2)}${last.color === 'w' ? '. ' : '... '}${last.san}`);
  points.push(`${played} ${played === 1 ? 'move' : 'moves'} played`);
  $('continue-points').replaceChildren(...points.map((text) => element('li', '', text)));
  useHeroBoard(`game ${game.id}`).update({
    board: position.board(),
    orientation: restored.color,
    lastMove: last ? { from: last.from, to: last.to } : null,
    check: position.inCheck() ? position.findPiece({ type: 'k', color: position.turn() })[0] : null,
  });
}

function renderHome() {
  const games = loadGames();
  const resumable = resumableGame(games);
  renderHero(resumable);
  renderProgress(games);
  $('feedback-nudge').hidden = finishedGames(games) < FEEDBACK_AFTER || readSetting('feedback') !== null;
  // Resume is the page's one primary action while a game waits.
  $('start-game').classList.toggle('primary', !resumable);
  $('start-game').classList.toggle('secondary', Boolean(resumable));
  renderStartButton();
}

function renderStartButton() {
  $('start-game').textContent = startButtonText(chosen('color'), chosen('level'));
}

function showDemoFrame(index) {
  useHeroBoard('demo').update({ ...demoFrames[index], orientation: 'w' });
}

// Reduced motion gets the final position, still.
function startDemo() {
  stopDemo();
  demoFrames ??= gameFrames(OPERA_GAME);
  if (reducedMotion()) {
    showDemoFrame(demoFrames.length - 1);
    return;
  }
  let step = 0;
  showDemoFrame(step);
  demoTimer = setInterval(() => {
    step = (step + 1) % (demoFrames.length + DEMO_HOLD);
    if (step < demoFrames.length) showDemoFrame(step);
  }, DEMO_MS);
}

function stopDemo() {
  clearInterval(demoTimer);
  demoTimer = null;
}

function setNav(screen) {
  for (const [id, name] of [['nav-play', 'play'], ['nav-games', 'games'], ['tabbar-play', 'play'], ['tabbar-games', 'games']]) {
    if (name === screen) $(id).setAttribute('aria-current', 'page');
    else $(id).removeAttribute('aria-current');
  }
}

function showHome(focus = true) {
  setMenu(false);
  showGamesSection(false);
  renderHome();
  gameView.hidden = true;
  homeEl.hidden = false;
  document.body.classList.remove('in-game');
  // The Back button of the browser was spent on entering the game; going Home by a button gives it back.
  if (history.state?.screen === 'game') history.back();
  window.scrollTo(0, 0);
  if (focus) $($('continue-resume').hidden ? 'start-game' : 'continue-resume').focus({ preventScroll: true });
}

function showGame() {
  stopDemo();
  setNav('play');
  homeEl.hidden = true;
  gameView.hidden = false;
  document.body.classList.add('in-game');
  if (history.state?.screen !== 'game') history.pushState({ screen: 'game' }, '');
  window.scrollTo(0, 0);
}

function showGamesSection(open) {
  $('home-main').hidden = open;
  $('games-section').hidden = !open;
  setNav(open ? 'games' : 'play');
  if (!open) return;
  stopDemo();
  gamesFilter = 'all';
  renderGames();
  window.scrollTo(0, 0);
  $('games-title').focus({ preventScroll: true });
}

// The Play tab and the logo: from a game they leave it as Home does, from My games they go back to Home.
function goPlay() {
  if (!gameView.hidden) leaveGame();
  else if (!$('games-section').hidden) {
    showGamesSection(false);
    renderHome();
  }
}

function goGames() {
  if (!gameView.hidden) leaveGame();
  showGamesSection(true);
}

function startNewGame() {
  showGame();
  newGame();
}

function askUnfinished(game, next = startNewGame) {
  unfinishedGame = game;
  unfinishedNext = next;
  const self = isSelfPlay(game);
  $('unfinished-text').textContent = self
    ? `You have an unfinished self-play game (move ${moveNumber(game)}). Resume it, or end it and start a new one?`
    : `You have an unfinished game vs ${opponentName(game)} (move ${moveNumber(game)}). Resume it, or resign it and start a new one?`;
  $('unfinished-resign').textContent = self ? 'End and start new' : 'Resign and start new';
  $('unfinished-resign').className = self ? 'secondary' : 'danger';
  unfinishedDialog.showModal();
}

function showImportCheck(kind, text) {
  importCheck.className = kind ? `import-check ${kind}` : 'import-check';
  importCheck.innerHTML = kind ? IMPORT_ICONS[kind] : '';
  if (text) importCheck.append(element('span', '', text));
}

function checkImport() {
  clearTimeout(importTimer);
  const parsed = importText.value.trim() ? parsePgn(importText.value) : null;
  const valid = Boolean(parsed && !parsed.error);
  const names = valid ? playerNames(parsed.headers) : { w: 'White', b: 'Black' };
  for (const input of importDialog.querySelectorAll('input[name="import-color"]')) {
    const side = input.value === 'w' ? 'White' : 'Black';
    const name = names[input.value];
    const label = input.nextElementSibling.querySelector('.segment-name');
    label.textContent = name;
    label.title = name === side ? '' : name;
    if (name === side) input.removeAttribute('aria-label');
    else input.setAttribute('aria-label', `${name} (${side})`);
  }
  $('import-submit').disabled = !valid;
  if (!parsed) showImportCheck(null);
  else if (parsed.error) showImportCheck('error', parsed.error);
  else showImportCheck('ok', pgnSummary(parsed.chess, parsed.headers, openingOf(openingTable(), parsed.chess.history({ verbose: true }).map((m) => m.after))?.name));
}

function openImport() {
  importDialog.querySelector('input[name="import-color"][value="w"]').checked = true;
  checkImport();
  importDialog.showModal();
  importText.focus();
}

async function readImportFile(file) {
  if (!file) return;
  if (file.size > IMPORT_MAX_BYTES) {
    showImportCheck('error', 'This file is over 200 KB. Choose a file with a single game.');
    $('import-submit').disabled = true;
    return;
  }
  try {
    importText.value = await file.text();
  } catch {
    showImportCheck('error', 'This file could not be read. Try copying the game and pasting it instead.');
    $('import-submit').disabled = true;
    return;
  }
  checkImport();
  importText.focus();
}

const FEEDBACK_LABELS = { helpful: { 'A lot': 'Helps a lot' }, confusing: { No: 'Nothing' } };
// An answer that excludes every other answer to its question.
const FEEDBACK_ALONE = { confusing: 'No' };
const FEEDBACK_MOUTHS = { 'A lot': 'M13 24q7 7 14 0', 'A little': 'M14 25.5q6 2.5 12 0', 'Not really': 'M14 27.5q6-4.5 12 0' };
const FEEDBACK_ADVANCE_MS = 250;
const CHECK_ICON = '<svg class="fb-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" /></svg>';
const LAST_STEP = QUESTIONS.length;

function feedbackAnswersBody() {
  const body = {};
  for (const [id, answer] of Object.entries(feedbackAnswers)) if (answer?.length) body[id] = answer;
  return body;
}

function feedbackPicked(question, option) {
  const answer = feedbackAnswers[question.id];
  return question.many ? Boolean(answer?.includes(option)) : answer === option;
}

function pickFeedback(question, option) {
  clearTimeout(feedbackTimer);
  if (question.many) {
    const list = feedbackAnswers[question.id] ?? [];
    const alone = FEEDBACK_ALONE[question.id];
    if (list.includes(option)) feedbackAnswers[question.id] = list.filter((o) => o !== option);
    else feedbackAnswers[question.id] = option === alone ? [option] : [...list.filter((o) => o !== alone), option];
  } else {
    feedbackAnswers[question.id] = option;
    feedbackTimer = setTimeout(() => goFeedback(feedbackStep + 1), FEEDBACK_ADVANCE_MS);
  }
  for (const button of $('fb-step').querySelectorAll('.fb-option')) button.setAttribute('aria-pressed', String(feedbackPicked(question, button.dataset.option)));
}

function feedbackOption(question, option) {
  const face = question.id === 'helpful';
  const button = element('button', `fb-option${face ? ' face' : question.many ? ' tile' : ''}`);
  button.type = 'button';
  button.dataset.option = option;
  button.setAttribute('aria-pressed', String(feedbackPicked(question, option)));
  if (face) button.innerHTML = `<svg class="fb-face" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" /><circle class="eye" cx="14.5" cy="16" r="2" /><circle class="eye" cx="25.5" cy="16" r="2" /><path d="${FEEDBACK_MOUTHS[option]}" /></svg>`;
  else if (question.many) button.innerHTML = CHECK_ICON;
  button.append(element('span', 'fb-label', FEEDBACK_LABELS[question.id]?.[option] ?? option));
  button.addEventListener('click', () => pickFeedback(question, option));
  return button;
}

// Steps 0 to 5 ask the questions, LAST_STEP takes the note and sends, and 'thanks' follows a sent form.
function renderFeedback(focus = false) {
  const step = feedbackStep;
  const thanks = step === 'thanks';
  const question = QUESTIONS[step];
  const empty = !Object.keys(feedbackAnswersBody()).length;
  // Hidden but still taking its place, so the progress stays centred.
  $('fb-back').style.visibility = thanks || step === 0 ? 'hidden' : '';
  $('fb-count').textContent = thanks ? '' : question ? `${step + 1} of ${QUESTIONS.length}` : 'Last step';
  $('fb-dots').replaceChildren(...(thanks ? [] : QUESTIONS.map((q, i) => element('i', i < step ? 'done' : i === step ? 'now' : ''))));
  $('fb-foot').hidden = !question;
  $('fb-next').hidden = !question?.many;
  const nodes = [];
  if (question) {
    nodes.push(element('h2', 'fb-title', question.text));
    if (question.many) nodes.push(element('p', 'fb-hint', 'Pick any that fit.'));
    const options = element('div', `fb-options ${question.id === 'helpful' ? 'faces' : question.many ? 'tiles' : 'list'}`);
    options.append(...question.options.map((option) => feedbackOption(question, option)));
    nodes.push(options);
  } else if (thanks) {
    const done = element('button', 'primary large block', 'Close');
    done.type = 'button';
    done.addEventListener('click', () => feedbackDialog.close());
    const icon = element('span', 'fb-done-icon');
    icon.innerHTML = CHECK_ICON;
    nodes.push(icon, element('h2', 'fb-title', 'Thanks! This helps a lot.'), done);
  } else if (empty) {
    const close = element('button', 'primary large block', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => feedbackDialog.close());
    nodes.push(element('h2', 'fb-title', 'Nothing to send yet'), element('p', 'fb-hint', 'You skipped every question. Go back to answer one, or close.'), close);
  } else {
    const label = element('label', 'fb-note');
    label.append(element('span', 'fb-title', 'Anything else? (optional)'));
    const input = element('input', '');
    Object.assign(input, { type: 'text', maxLength: NOTE_MAX, autocomplete: 'off', value: feedbackNote });
    input.addEventListener('input', () => (feedbackNote = input.value));
    label.append(input);
    const send = element('button', 'primary large block', feedbackSending ? 'Sending...' : feedbackError ? 'Retry' : 'Send');
    const plain = element('button', 'ghost block', 'Send without a note');
    send.type = plain.type = 'button';
    send.disabled = plain.disabled = feedbackSending;
    send.addEventListener('click', () => sendFeedback(true));
    plain.addEventListener('click', () => sendFeedback(false));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendFeedback(true);
    });
    nodes.push(label);
    if (feedbackError) {
      const error = element('p', 'modal-error', feedbackError);
      error.setAttribute('role', 'alert');
      nodes.push(error);
    }
    nodes.push(send, plain);
  }
  const box = $('fb-step');
  box.replaceChildren(...nodes);
  box.querySelector('.fb-title').id = 'feedback-title';
  if (focus) (box.querySelector('[aria-pressed="true"], .fb-option, input, button') ?? $('feedback-close')).focus();
}

function goFeedback(step) {
  clearTimeout(feedbackTimer);
  const before = feedbackStep;
  feedbackStep = Math.max(0, Math.min(LAST_STEP, step));
  feedbackError = '';
  renderFeedback(true);
  const box = $('fb-step');
  box.classList.remove('enter-next', 'enter-back');
  // Restarts the entrance animation for the new step.
  void box.offsetWidth;
  box.classList.add(feedbackStep < before ? 'enter-back' : 'enter-next');
}

function openFeedback() {
  if (feedbackStep === 'thanks') {
    for (const id of Object.keys(feedbackAnswers)) delete feedbackAnswers[id];
    feedbackNote = '';
  }
  feedbackStep = 0;
  feedbackError = '';
  feedbackDialog.showModal();
  renderFeedback(true);
}

async function sendFeedback(withNote) {
  const body = feedbackAnswersBody();
  if (feedbackSending || !Object.keys(body).length) return;
  const note = withNote ? feedbackNote.trim() : '';
  if (note) body.note = note;
  feedbackSending = true;
  feedbackError = '';
  renderFeedback();
  let status = 0;
  try {
    status = (await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, version }) })).status;
  } catch {
    // Offline or the request was blocked; status stays 0.
  }
  feedbackSending = false;
  if (status >= 200 && status < 300) {
    writeSetting('feedback', 'sent');
    $('feedback-nudge').hidden = true;
    feedbackStep = 'thanks';
    renderFeedback(true);
    return;
  }
  feedbackError = status === 429 ? 'Thanks! That is a lot of messages at once. Please try again in a minute.' : 'Sorry, that did not send. Check your connection and try again.';
  renderFeedback(true);
}

function goTo(ply) {
  if (pending || preview || retry) return;
  const history = chess.history({ verbose: true });
  const from = viewPly ?? history.length;
  const to = ply ?? history.length;
  if (from === to) return;
  viewPly = ply;
  const move = history[to - 1];
  if (soundOn && move) playSound(soundFor(move, positionAt(chess, to)));
  update();
  refreshCoach();
}

function navigate(action) {
  if (preview) {
    const total = preview.moves.length;
    preview.index = Math.max(0, Math.min(total, { first: 0, back: preview.index - 1, forward: preview.index + 1, last: total }[action]));
    update();
    board.setArrows(previewArrows());
    return;
  }
  goTo(navigatePly(action, viewPly, chess.history().length));
}

$('brand-home').addEventListener('click', goPlay);
$('nav-play').addEventListener('click', goPlay);
$('nav-games').addEventListener('click', goGames);
$('tabbar-play').addEventListener('click', goPlay);
$('tabbar-games').addEventListener('click', goGames);
$('tabbar-feedback').addEventListener('click', openFeedback);
// Only one unfinished game is kept, so starting another asks what to do with it first.
$('start-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const unfinished = resumableGame(loadGames());
  if (unfinished) askUnfinished(unfinished);
  else startNewGame();
});
$('unfinished-resume').addEventListener('click', () => {
  unfinishedDialog.close();
  resumeGame(unfinishedGame);
});
$('unfinished-resign').addEventListener('click', () => {
  unfinishedDialog.close();
  updateGame(unfinishedGame.id, closeChanges(unfinishedGame));
  unfinishedNext();
});
$('continue-resume').addEventListener('click', () => {
  const game = resumableGame(loadGames());
  if (game) resumeGame(game);
  else renderHome();
});
$('start-import').addEventListener('click', openImport);
$('how-import').addEventListener('click', openImport);
$('open-games').addEventListener('click', () => showGamesSection(true));
$('start-form').addEventListener('change', renderStartButton);
$('how-open').addEventListener('click', () => {
  $('how-dialog-body').append(howSteps);
  $('how-dialog').showModal();
});
$('how-close').addEventListener('click', () => $('how-dialog').close());
$('about-open').addEventListener('click', () => $('about-dialog').showModal());
$('about-close').addEventListener('click', () => $('about-dialog').close());
$('feedback-open').addEventListener('click', openFeedback);
$('nudge-open').addEventListener('click', openFeedback);
$('nudge-close').addEventListener('click', () => {
  writeSetting('feedback', 'dismissed');
  $('feedback-nudge').hidden = true;
});
$('feedback-close').addEventListener('click', () => feedbackDialog.close());
feedbackDialog.addEventListener('close', () => clearTimeout(feedbackTimer));
$('fb-back').addEventListener('click', () => goFeedback(feedbackStep - 1));
$('fb-skip').addEventListener('click', () => goFeedback(feedbackStep + 1));
$('fb-next').addEventListener('click', () => goFeedback(feedbackStep + 1));
for (const tab of Object.keys(TAB_PANELS)) $(`tab-${tab}`).addEventListener('click', () => selectTab(tab));
moreButton.addEventListener('click', () => setMenu(moreMenu.hidden));
moreMenu.addEventListener('click', (e) => {
  if (e.target.closest('.menu-item')) setMenu(false);
});
document.addEventListener('pointerdown', (e) => {
  if (!moreMenu.hidden && !e.target.closest('.menu-wrap')) setMenu(false);
});
offerButton.addEventListener('click', offerDraw);
resignButton.addEventListener('click', () => {
  if (resignButton.disabled) return;
  $('resign-title').textContent = selfPlay ? 'End this game?' : 'Resign this game?';
  $('resign-text').textContent = selfPlay ? 'It is saved in My games.' : `It counts as a loss against ${botPersona(gameLevel).name} and is saved in My games.`;
  $('resign-confirm').textContent = selfPlay ? 'End game' : 'Resign';
  $('resign-confirm').className = selfPlay ? 'primary' : 'danger';
  resignDialog.showModal();
});
$('resign-confirm').addEventListener('click', () => {
  resignDialog.close();
  if (selfPlay) endGame('*', 'You ended this game.');
  else endGame(playerColor === 'w' ? '0-1' : '1-0', `You resigned. ${botPersona(gameLevel).name} wins.`);
});
$('resign-keep').addEventListener('click', () => resignDialog.close());
$('resign-close').addEventListener('click', () => resignDialog.close());
// The Resign item that opened the dialog sits in the closed menu, so focus goes back to the menu button.
resignDialog.addEventListener('close', () => {
  if (!isOver() && !gameView.hidden) moreButton.focus();
});
$('flip').addEventListener('click', flipBoard);
$('menu-flip').addEventListener('click', flipBoard);
$('menu-moves').addEventListener('click', openMoves);
$('menu-what-if').addEventListener('click', toggleWhatIf);
$('game-back').addEventListener('click', goPlay);
$('moves-close').addEventListener('click', () => movesDialog.close());
movesDialog.addEventListener('close', () => {
  $('panel-moves').append(movesEl);
  panelEl.append(navEl);
  if (!gameView.hidden) moreButton.focus();
});
takeBackButton.addEventListener('click', () => {
  cancelBot();
  cancelPending();
  verdictToken++;
  viewPly = null;
  prompt = null;
  drawNote = null;
  overDismissed = false;
  if (selfPlay) chess.undo();
  else takeBack(chess, playerColor);
  update();
  refreshCoach();
  if (reportOpen) analyseGame();
});
function setSound(on) {
  soundOn = on;
  writeSetting('sound', soundOn ? 'on' : 'off');
  renderSoundButton();
}
soundButton.addEventListener('click', () => setSound(!soundOn));
// Phones keep Sound in the More menu instead of the toolbar.
$('sound-on').addEventListener('change', (e) => setSound(e.target.checked));
coachToggle.addEventListener('change', () => {
  coachOn = coachToggle.checked;
  writeSetting('coach', coachOn ? 'on' : 'off');
  update();
  refreshCoach();
});
answersToggle.addEventListener('change', () => {
  answersOn = answersToggle.checked;
  writeSetting('answers', answersOn ? 'on' : 'off');
  if (!answersOn) return;
  revealed = true;
  renderCoach();
});
whatIfButton.addEventListener('click', toggleWhatIf);
evalToggle.addEventListener('change', () => {
  evalOn = evalToggle.checked;
  writeSetting('evalbar', evalOn ? 'on' : 'off');
  renderEval();
});
$('game-over-close').addEventListener('click', dismissGameOver);
$('game-over-review').addEventListener('click', showReview);
$('game-over-new').addEventListener('click', leaveGame);
warnToggle.addEventListener('change', () => {
  warnOn = warnToggle.checked;
  writeSetting('warning', warnOn ? 'on' : 'off');
});
function playAnyway() {
  if (!pending) return;
  const { from, to, promotion } = pending.move;
  pending = null;
  commitMove({ from, to, promotion });
}

function chooseAnother() {
  pending = null;
  update();
  renderCoach();
}

$('warning-play').addEventListener('click', playAnyway);
$('warning-back').addEventListener('click', chooseAnother);
reviewButton.addEventListener('click', openReport);
$('report-close').addEventListener('click', () => {
  reportOpen = false;
  reportToken++;
  reportProgress = null;
  guide = null;
  retry = null;
  retryToken++;
  update();
});
$('import').addEventListener('click', openImport);
$('import-cancel').addEventListener('click', () => importDialog.close());
$('import-close').addEventListener('click', () => importDialog.close());
importText.addEventListener('input', () => {
  clearTimeout(importTimer);
  importTimer = setTimeout(checkImport, IMPORT_CHECK_MS);
});
$('import-file-open').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', (e) => {
  readImportFile(e.target.files[0]);
  // Cleared so choosing the same file again still fires change.
  e.target.value = '';
});
importDialog.addEventListener('close', () => clearTimeout(importTimer));
$('import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const parsed = parsePgn(importText.value);
  if (parsed.error) {
    showImportCheck('error', parsed.error);
    return;
  }
  const color = chosen('import-color');
  const names = playerNames(parsed.headers);
  const record = {
    id: newId(),
    date: new Date().toISOString(),
    source: 'Imported',
    opponent: names[color === 'w' ? 'b' : 'w'],
    color,
    result: gameResult(parsed.chess, parsed.headers),
    pgn: parsed.chess.pgn(),
    opening: openingOf(openingTable(), parsed.chess.history({ verbose: true }).map((m) => m.after))?.name ?? null,
    counts: null,
    accuracy: null,
    categories: [],
  };
  saveUnfinished();
  saveGame(record);
  importText.value = '';
  importDialog.close();
  showGame();
  loadGame(parsed, color, record);
});
// pagehide also fires when the tab closes or reloads; a page restored from the back/forward cache carries on with the same game id.
window.addEventListener('pagehide', saveUnfinished);
stackedLayout.addEventListener('change', () => {
  setMenu(false);
  if (movesDialog.open) movesDialog.close();
  placeToolbar();
  update();
  renderCoach();
});
hoverless.addEventListener('change', () => {
  picked = null;
  renderCoach();
});
// Leaving a game by a button calls history.back(), whose popstate lands after showHome scrolled to the top;
// the browser would then restore Home's old scroll and hide the Continue card.
history.scrollRestoration = 'manual';
// Back from the game returns to Home instead of leaving the site.
window.addEventListener('popstate', () => {
  if (!gameView.hidden) leaveGame();
});
$('option-close').addEventListener('click', () => optionDialog.close());
$('option-show').addEventListener('click', () => {
  optionDialog.close();
  startPreview(detailsOption);
});
$('preview-back').addEventListener('click', stopPreview);
for (const action of ['first', 'back', 'forward', 'last']) {
  $(`nav-${action}`).addEventListener('click', () => navigate(action));
}
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !moreMenu.hidden) {
    setMenu(false);
    moreButton.focus();
    return;
  }
  if (e.key === 'Escape' && whyOption && !document.querySelector('dialog[open]')) {
    closeWhy();
    return;
  }
  if (e.key === 'Escape' && !gameOverEl.hidden) {
    dismissGameOver();
    return;
  }
  if (e.key === 'Escape' && preview && !document.querySelector('dialog[open]')) {
    stopPreview();
    return;
  }
  const action = NAV_KEYS[e.key];
  if (!action || !homeEl.hidden || pending || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select, textarea, input:not([type="checkbox"])')) return;
  e.preventDefault();
  navigate(action);
});

renderSoundButton();
placeToolbar();
warnToggle.checked = warnOn;
// Dev-only hook so browser checks can set up a position (promotion, check) without any UI for it.
if (import.meta.env.DEV) {
  window.chessCoach = {
    setPosition: (fen) => {
      showGame();
      resetGame(new Chess(fen), new Chess(fen).turn());
    },
  };
}
// A reload while playing starts on Home, where the game can be resumed.
if (history.state?.screen === 'game') history.replaceState(null, '');
update();
renderCoach();
showHome(false);
loadOpenings().then(() => {
  update();
  renderCoach();
  if (homeEl.hidden) return;
  if ($('games-section').hidden) renderHome();
  else renderGames();
});
