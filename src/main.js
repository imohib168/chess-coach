import { Chess } from 'chess.js';
import { createBoard, pieceImage } from './board.js';
import { pieceUrl } from './pieces.js';
import { createEngine } from './engine.js';
import { LEVELS, fallbackMove, inOpening, levelById, lineValue, pickMove, searchLines } from './bot.js';
import { nullMoveFen, whatIfReport } from './coach.js';
import { BOT_OFFER_PLIES, DRAWN_PLIES, botOffersDraw, drawOfferReply, fiftyMoveNote, isDrawnPosition, makesThreefold, movesPlayed } from './draws.js';
import { fromUci, gameOverText, legalUciMoves, lineMoves, lineText, movePairs, navigatePly, positionAt, reviewPly, takeBack, toUci } from './game.js';
import { mistakeCandidates, optionDetails, tutorReport, verdictReport } from './reasoning.js';
import { bookPlies, loadOpenings, openingAt, openingNote, openingOf, openingTable } from './openings.js';
import { capturedPieces, materialBalance } from './material.js';
import { playSound, soundFor, unlockAudio } from './sound.js';
import { gamePgn, gameResult, parsePgn, playerNames, resultFor } from './pgn.js';
import { LABELS, bestText, blunderWarning, gameLessons, judgeRetry, moveLabel, retryHint, reviewGame, topMistakes, walkStep } from './review.js';
import { deleteGame, loadGames, readSetting, saveGame, updateGame, writeSetting } from './storage.js';
import { evalDisplay } from './evalbar.js';
import { GRAPH, drawGraph, plyAt } from './evalgraph.js';
import { gamePhase, phaseOf, phaseStats, phaseText, progressStats, tallyText, verdictTally } from './stats.js';
import { reducedMotion } from './anim.js';
import { OPERA_GAME, botPersona, gameFrames, startButtonText } from './start.js';

const $ = (id) => document.getElementById(id);
const startEl = $('start-screen');
const gameView = $('game-view');
const moreButton = $('more');
const moreMenu = $('more-menu');
const leavePrompt = $('leave-prompt');
const takeBackButton = $('take-back');
const statusEl = $('status');
const movesEl = $('moves');
const soundButton = $('sound');
const coachToggle = $('coach-on');
const whatIfButton = $('what-if');
const coachBody = $('coach-body');
const topBar = $('bar-top');
const bottomBar = $('bar-bottom');
const warnToggle = $('warn-on');
const reviewButton = $('review');
const reportBody = $('report-body');
const importDialog = $('import-dialog');
const importText = $('import-text');
const importError = $('import-error');
const gamesDialog = $('games-dialog');
const gamesBody = $('games-body');
const offerButton = $('offer-draw');
const resignButton = $('resign');
const promptEl = $('game-prompt');
const evalToggle = $('eval-on');
const evalBar = $('evalbar');
const toastEl = $('board-toast');
const gameOverEl = $('game-over');
const optionDialog = $('option-dialog');
const previewBar = $('preview-bar');
const COACH_SEARCH = { depth: 11, multipv: 5 };
const THREAT_SEARCH = { depth: 10, multipv: 3 };
const MOVE_SEARCH = { depth: 11, multipv: 1 };
const CHECK_SEARCH = { depth: 10, multipv: 1 };
const CHECK_TIMEOUT = 3000;
const CHECKING_DELAY = 150;
const VERDICT_MARKS = { Best: '!', Good: '\u2713', Inaccuracy: '?!', Mistake: '?', Blunder: '??' };
const OWN_MOVE_VIEW = { lines: [{ text: 'This was your move. Step forward to see their reply.', kind: 'note' }], arrows: [], marks: [] };
const NAV_KEYS = { ArrowLeft: 'back', ArrowRight: 'forward', ArrowUp: 'first', Home: 'first', ArrowDown: 'last', End: 'last' };
const TAB_PANELS = { coach: 'panel-coach', moves: 'panel-moves', review: 'report' };
const VERDICT_ICONS = { Best: '\u2605', Good: '\u2713', Inaccuracy: '?!', Mistake: '?', Blunder: '??' };
const BOOK_ICON = '\u2261';
const RETRY_TRIES = 3;
const RESULT_CHIPS = { Won: 'W', Lost: 'L', Draw: 'D', Unfinished: '-' };
const TOAST_MS = 1400;
const DEMO_MS = 1500;
// Steps the backdrop game stays on its final checkmate before it starts over.
const DEMO_HOLD = 3;
const personAvatar = topBar.querySelector('.avatar').innerHTML;

const savedLevel = levelById(readSetting('level')).id;
for (const level of LEVELS) {
  const persona = botPersona(level.id);
  const label = Object.assign(document.createElement('label'), { className: 'bot-card' });
  label.innerHTML = `<input type="radio" name="level" value="${level.id}" /><span class="bot-face"><svg class="bot-avatar" viewBox="0 0 48 48" aria-hidden="true">${persona.avatar}</svg><span class="bot-name">${persona.name}</span><span class="bot-rating">${persona.label}</span><span class="bot-style">${persona.style}</span><svg class="bot-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" /></svg></span>`;
  label.querySelector('input').checked = level.id === savedLevel;
  $('level').append(label);
}
for (const img of startEl.querySelectorAll('img[data-piece]')) img.src = pieceUrl({ color: img.dataset.piece[0], type: img.dataset.piece[1] });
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
let orientation = 'w';
let botThinking = false;
let turnToken = 0;
let soundOn = readSetting('sound') !== 'off';
let coachOn = readSetting('coach') !== 'off';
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
// 'resign' while the player confirms resigning, 'offer' while the bot's draw offer is shown.
let prompt = null;
let drawAsking = false;
// The answer to the player's draw offer: status text and the coach's one-line reason.
let drawNote = null;
let lastBotOffer = null;
let activeTab = 'coach';
// A line from one of the coach's options played on the board; the game itself is not touched.
let preview = null;
let detailsOption = null;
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
let howOpen = false;
// While the start screen shows, the board behind it plays a famous game instead of the real one.
let demo = false;
let demoTimer = null;
let demoFrames = null;
const coachCache = new Map();
// White's engine score by FEN, from every search of a real game position, for the draw rules.
const evals = new Map();
const verdictCache = new Map();
// Real-position lines by FEN, so the verdict on the player's move reuses the coach's search of the position before it.
const positionLines = new Map();

const board = createBoard($('board'), {
  getMoves: (square) => (retryOpen() ? new Chess(retry.fen).moves({ square, verbose: true }) : canPlayerMove() ? chess.moves({ square, verbose: true }) : []),
  onMove: playerMove,
  onSquareClick: whatIfClick,
});

function canPlayerMove() {
  return viewPly === null && !whatIf && !preview && !retry && !botThinking && !loaded && !pending && !isOver() && chess.turn() === playerColor;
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
  if (warnOn && engineState === 'ready') {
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
      $('warning-back').focus();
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
  refreshVerdict();
  gameEnded();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function botTurn() {
  if (loaded || isOver() || chess.turn() === playerColor) return;
  const token = ++turnToken;
  botThinking = true;
  update();
  renderCoach();

  const level = levelById(chosen('level'));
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
}

function cancelBot() {
  turnToken++;
  if (botThinking) engine.stop();
  botThinking = false;
}

function newGame() {
  const choice = chosen('color');
  writeSetting('color', choice);
  writeSetting('level', chosen('level'));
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
  revealed = false;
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

function thinkingCard() {
  const box = card('thinking-card');
  const dots = element('span', 'dots');
  dots.setAttribute('aria-hidden', 'true');
  dots.append(element('i', ''), element('i', ''), element('i', ''));
  box.append(dots, element('span', '', engineState === 'loading' ? 'Loading the engine...' : 'Bot is thinking...'));
  return box;
}

// The opening the option's move enters, if the position after it has a name.
function optionOpening(option) {
  const after = lineMoves(option.fen, [option.line.move], 1)[0]?.after;
  return after ? openingAt(openingTable(), after) : null;
}

function optionRow(option, kind) {
  const { label, san, reason, move } = option;
  const row = element('li', '');
  const button = element('button', `option tone-${kind}`);
  button.type = 'button';
  button.title = 'See why';
  const name = element('strong', 'option-move', san);
  const opening = optionOpening(option);
  if (opening) name.append(element('span', 'option-opening', ` \u00b7 ${opening.name}`));
  button.append(element('span', `option-chip tone-${label === 'Best' ? 'best' : kind}`, label), name, element('span', 'option-why', 'Why? ›'), element('span', 'option-reason', reason));
  button.addEventListener('click', () => openDetails(option));
  if (move) {
    const arrow = { from: move.slice(0, 2), to: move.slice(2, 4) };
    const focus = () => board.focusArrow(preview ? null : arrow);
    const blur = () => board.focusArrow(null);
    button.addEventListener('mouseenter', focus);
    button.addEventListener('focus', focus);
    button.addEventListener('mouseleave', blur);
    button.addEventListener('blur', blur);
  }
  row.append(button);
  return row;
}

function openDetails(option) {
  detailsOption = option;
  const details = optionDetails(option);
  const tone = option.label === 'Best' ? 'best' : option.label === 'Tempting mistake' ? 'mistake' : 'good';
  $('option-title').textContent = option.san;
  const nodes = [element('p', `option-verdict tone-${tone}`, details.verdict)];
  const opening = optionOpening(option);
  if (opening) {
    nodes.push(element('h3', '', 'Opening'), element('p', 'option-opening-name', `${opening.name} (${opening.eco})`));
    const note = openingNote(opening.name);
    if (note) nodes.push(element('p', 'note', note));
  }
  if (details.does) nodes.push(element('h3', '', 'What it does'), element('p', '', details.does));
  nodes.push(element('h3', '', 'What happens next'));
  if (details.punish) nodes.push(element('p', 'option-punish', details.punish));
  nodes.push(
    details.moves.length
      ? element('p', 'option-line', `The engine expects: ${lineText(details.moves)}`)
      : element('p', 'note', 'The engine gave no line for this move.'),
  );
  $('option-body').replaceChildren(...nodes);
  $('option-show').disabled = !details.moves.length || pending !== null;
  optionDialog.showModal();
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
  if (demo) return;
  if (preview) board.setArrows(previewArrows());
  else if (retry || (guide && activeTab === 'review')) board.setArrows(reviewMarks.arrows, reviewMarks.marks);
  else board.setArrows(coachArrows.arrows, coachArrows.marks);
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
        body.append(element('p', 'options-hint', "Click a move to see why it's rated this way."), list);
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
  $('coach-off').hidden = coachOn;
  whatIfButton.hidden = !coachOn;
  whatIfButton.disabled = viewPly !== null || loaded !== null || preview !== null || retry !== null;
  whatIfButton.setAttribute('aria-pressed', String(whatIf !== null));
  coachBody.hidden = !coachOn;
  renderEval();
  if (!coachOn) {
    coachArrows = { arrows: [], marks: [] };
    drawArrows();
    return;
  }
  const view = whatIf?.view ?? coachView;
  const verdict = !whatIf && coachView ? verdictLine() : null;
  const declined = !whatIf && viewPly === null && drawNote?.coach ? { text: drawNote.coach, kind: 'info' } : null;
  const thinking = !whatIf && viewPly === null && botThinking;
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
  coachArrows = { arrows, marks: view?.marks ?? [] };
  drawArrows();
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

function renderEval() {
  evalToggle.checked = evalOn;
  evalBar.hidden = !evalOn || !coachOn;
  if (evalBar.hidden) return;
  const history = chess.history({ verbose: true });
  const ply = viewPly ?? history.length;
  // During a retry the bar would give the answer away.
  const secret = retry !== null || (viewPly === null && !loaded && !isOver() && Boolean(coachView?.question) && !revealed);
  const shown = secret ? null : evalDisplay(scoreAt(ply, history));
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
  if (loaded) return `${over ?? 'Game loaded for review.'} Press New game to play.`;
  if (over) return over;
  if (engineState === 'failed') return 'The engine could not start. Reload the page to try again.';
  return [turnStatus(), drawNote?.status, fiftyMoveNote(chess.fen())].filter(Boolean).join(' ');
}

function turnStatus() {
  if (botThinking) return engineState === 'loading' ? 'Loading the engine...' : 'Bot is thinking...';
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
      button.addEventListener('click', () => goTo(reviewPly(target, total)));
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
  const bot = !loaded && color !== playerColor;
  const persona = bot ? botPersona(chosen('level')) : null;
  const name = loaded ? loaded.names[color] : persona ? persona.name : 'You';
  const detail = persona ? persona.label : color === 'w' ? 'White' : 'Black';
  const avatar = bar.querySelector('.avatar');
  if (avatar.dataset.who !== (persona?.level ?? 'person')) {
    avatar.dataset.who = persona?.level ?? 'person';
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
  if (!demo) {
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
  }
  const note = viewPly === null ? [] : [Object.assign(document.createElement('span'), { className: 'review-note', textContent: reviewNote(history) })];
  statusEl.replaceChildren(liveStatus(), ...note);
  statusEl.classList.toggle('over', isOver());
  statusEl.classList.toggle('reviewing', viewPly !== null);
  takeBackButton.disabled = loaded !== null || ended !== null || preview !== null || retry !== null || !history.some((m) => m.color === playerColor);
  offerButton.disabled = drawAsking || !canPlayerMove();
  resignButton.disabled = loaded !== null || isOver() || preview !== null;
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
  if (chess.isCheckmate()) return chess.turn() === playerColor ? 'Checkmate. The bot wins.' : 'Checkmate. You win.';
  return ended?.text ?? gameOverText(chess);
}

function renderGameOver() {
  const show = isOver() && viewPly === null && !loaded && !overDismissed && startEl.hidden;
  gameOverEl.hidden = !show;
  if (!show) return;
  $('game-over-title').textContent = overHeadline();
  const report = currentReport();
  const moves = Math.ceil(chess.history().length / 2);
  const stats = [`${moves} ${moves === 1 ? 'move' : 'moves'}`];
  if (report.accuracy !== null) stats.push(`Accuracy ${report.accuracy}%`);
  else if (report.total && engineState !== 'failed') stats.push('Accuracy: analysing...');
  $('game-over-stats').textContent = stats.join(' \u00b7 ');
}

function dismissGameOver() {
  overDismissed = true;
  gameOverEl.hidden = true;
}

function renderPrompt() {
  const show = (prompt === 'resign' && !resignButton.disabled) || (prompt === 'offer' && !isOver() && !loaded);
  promptEl.hidden = !show;
  if (!show) return;
  const resigning = prompt === 'resign';
  const yes = element('button', resigning ? 'danger' : 'primary', resigning ? 'Yes' : 'Accept');
  const no = element('button', '', resigning ? 'No' : 'Decline');
  yes.type = no.type = 'button';
  yes.addEventListener('click', () => (resigning ? endGame(playerColor === 'w' ? '0-1' : '1-0', `You resigned. ${playerColor === 'w' ? 'Black' : 'White'} wins.`) : endGame('1/2-1/2', 'Draw by agreement.')));
  no.addEventListener('click', () => {
    prompt = null;
    renderPrompt();
  });
  promptEl.replaceChildren(resigning ? 'Resign? ' : 'The bot offers a draw. ', yes, no);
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
  openReport();
}

function saveCurrentGame() {
  const level = levelById(chosen('level')).label;
  const bot = `Bot (${level})`;
  const result = ended?.result ?? gameResult(chess);
  const headers = { Date: today(), White: playerColor === 'w' ? 'You' : bot, Black: playerColor === 'b' ? 'You' : bot, Result: result };
  gameRecord = {
    id: gameRecord?.id ?? newId(),
    date: gameRecord?.date ?? new Date().toISOString(),
    source: level,
    opponent: bot,
    color: playerColor,
    result,
    pgn: gamePgn(chess, headers),
    opening: openingOf(openingTable(), chess.history({ verbose: true }).map((m) => m.after))?.name ?? null,
    counts: null,
    accuracy: null,
    categories: [],
  };
  saveGame(gameRecord);
}

// Keeps a game the player has moved in as unfinished, however it is left.
function saveUnfinished() {
  if (loaded || isOver() || !chess.history({ verbose: true }).some((m) => m.color === playerColor)) return;
  saveCurrentGame();
}

// Leaving ends the game for good: a game with a move of the player's is kept as unfinished, and
// marking it ended stops the bot, a draw offer and any search from carrying on behind the start screen.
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
  showStart();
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

function openReport() {
  reportOpen = true;
  selectTab('review');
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
  return box;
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
  resetGame(parsed.chess, color, playerNames(parsed.headers));
  gameRecord = record;
  openReport();
}

function renderGames(confirmId = null, error = '') {
  const games = loadGames();
  const nodes = [element('h3', '', 'Your most common mistakes')];
  const top = topMistakes(games);
  if (!top.length) nodes.push(element('p', 'note', 'No mistakes recorded yet.'));
  const common = element('ol', 'common-mistakes');
  for (const { category, count, lesson } of top) {
    const item = element('li', '');
    item.append(element('strong', '', `${category} (${count})`), element('span', 'lesson', lesson));
    common.append(item);
  }
  if (top.length) nodes.push(common);
  nodes.push(element('h3', '', 'Saved games'));
  if (error) nodes.push(element('p', 'modal-error', error));
  if (!games.length) nodes.push(element('p', 'note', 'No saved games yet. Finished, left (unfinished) and imported games appear here.'));
  const list = element('ul', 'games-list');
  for (const game of games) {
    const row = element('li', 'game-row');
    const open = element('button', 'game-open');
    open.type = 'button';
    const date = new Date(game.date).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    open.append(
      element('span', 'game-date', date),
      element('span', 'game-opponent', game.source === 'Imported' ? `${game.opponent} (imported)` : game.opponent),
      element('span', '', game.color === 'b' ? 'Black' : 'White'),
      element('span', '', resultFor(game.result, game.color)),
      element('span', 'game-accuracy', game.accuracy == null ? 'Not analysed' : `${game.accuracy}%`),
    );
    const opening = game.opening ?? savedOpening(game);
    if (opening) open.append(element('span', 'game-opening', opening));
    open.addEventListener('click', () => {
      const parsed = parsePgn(String(game.pgn ?? ''));
      if (parsed.error) {
        renderGames(null, `This game could not be opened. ${parsed.error}`);
        return;
      }
      saveUnfinished();
      gamesDialog.close();
      hideStart();
      loadGame(parsed, game.color === 'b' ? 'b' : 'w', game);
    });
    row.append(open);
    if (confirmId === game.id) {
      const yes = element('button', 'danger', 'Yes');
      const no = element('button', '', 'No');
      yes.type = no.type = 'button';
      yes.addEventListener('click', () => {
        deleteGame(game.id);
        renderGames();
      });
      no.addEventListener('click', () => renderGames());
      const confirm = element('span', 'confirm', 'Delete? ');
      confirm.append(yes, no);
      row.append(confirm);
    } else {
      const remove = element('button', 'game-delete', 'Delete');
      remove.type = 'button';
      remove.addEventListener('click', () => renderGames(game.id));
      row.append(remove);
    }
    list.append(row);
  }
  if (games.length) nodes.push(list);
  gamesBody.replaceChildren(...nodes);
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
  if (open) moreMenu.querySelector('button:not(:disabled), input')?.focus();
}

function statTile(label, value, valueClass = '') {
  const tile = element('div', 'stat-tile');
  tile.append(element('dt', '', label), element('dd', valueClass, value));
  return tile;
}

function renderProgress() {
  const stats = progressStats(loadGames());
  $('progress').hidden = !stats.played;
  $('how').hidden = stats.played > 0 && !howOpen;
  $('how-toggle').setAttribute('aria-expanded', String(!$('how').hidden));
  if (!stats.played) return;
  const numbers = element('dl', 'stat-tiles');
  numbers.append(
    statTile('Games played', String(stats.played)),
    stats.accuracy === null ? statTile('Average accuracy', 'Not analysed yet', 'pending') : statTile('Average accuracy', `${stats.accuracy}%`),
  );
  const recent = element('ol', 'recent-results');
  recent.setAttribute('aria-label', 'Last results, newest first');
  for (const result of stats.recent) {
    const chip = element('li', `result-chip ${result.toLowerCase()}`, RESULT_CHIPS[result]);
    chip.title = result;
    chip.setAttribute('aria-label', result);
    recent.append(chip);
  }
  const results = element('div', 'stat-panel');
  results.append(element('h3', '', `Last ${stats.recent.length === 1 ? 'result' : `${stats.recent.length} results`}`), recent);
  const mistake = element('div', 'stat-panel progress-mistake');
  mistake.append(element('h3', '', 'Most common mistake'));
  if (stats.common) mistake.append(element('strong', '', `${stats.common.category} (${stats.common.count})`), element('p', 'lesson', stats.common.lesson));
  else mistake.append(element('p', 'note', 'No mistakes recorded yet.'));
  $('progress-body').replaceChildren(numbers, results, mistake);
}

function renderStartButton() {
  $('start-game').textContent = startButtonText(chosen('color'), chosen('level'));
}

function showDemoFrame(index) {
  board.update({ ...demoFrames[index], orientation: 'w' });
}

// Reduced motion gets the final position, still.
function startDemo() {
  stopDemo();
  demo = true;
  demoFrames ??= gameFrames(OPERA_GAME);
  board.setArrows([]);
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
  demo = false;
  clearInterval(demoTimer);
  demoTimer = null;
}

function showStart() {
  setMenu(false);
  leavePrompt.hidden = true;
  renderProgress();
  renderStartButton();
  startEl.hidden = false;
  gameView.inert = true;
  startDemo();
  $('start-game').focus();
}

function hideStart() {
  stopDemo();
  startEl.hidden = true;
  gameView.inert = false;
}

function openImport() {
  importError.textContent = '';
  importDialog.showModal();
}

function openGames() {
  renderGames();
  gamesDialog.showModal();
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

$('new-game').addEventListener('click', () => {
  if (loaded || isOver() || !chess.history().length) {
    leaveGame();
    return;
  }
  leavePrompt.hidden = false;
  $('leave-no').focus();
});
$('leave-yes').addEventListener('click', leaveGame);
$('leave-no').addEventListener('click', () => {
  leavePrompt.hidden = true;
});
$('start-form').addEventListener('submit', (e) => {
  e.preventDefault();
  hideStart();
  newGame();
});
$('start-import').addEventListener('click', openImport);
$('start-games').addEventListener('click', openGames);
$('start-form').addEventListener('change', renderStartButton);
$('how-toggle').addEventListener('click', () => {
  howOpen = !howOpen;
  renderProgress();
});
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
  prompt = 'resign';
  renderPrompt();
});
$('flip').addEventListener('click', () => {
  orientation = orientation === 'w' ? 'b' : 'w';
  update();
});
takeBackButton.addEventListener('click', () => {
  cancelBot();
  cancelPending();
  verdictToken++;
  viewPly = null;
  prompt = null;
  drawNote = null;
  overDismissed = false;
  takeBack(chess, playerColor);
  update();
  refreshCoach();
  if (reportOpen) analyseGame();
});
soundButton.addEventListener('click', () => {
  soundOn = !soundOn;
  writeSetting('sound', soundOn ? 'on' : 'off');
  renderSoundButton();
});
coachToggle.addEventListener('change', () => {
  coachOn = coachToggle.checked;
  writeSetting('coach', coachOn ? 'on' : 'off');
  update();
  refreshCoach();
});
whatIfButton.addEventListener('click', () => {
  if (viewPly !== null) return;
  whatIf = whatIf ? null : { from: null, view: whatIfReport(chess.fen(), null) };
  update();
  renderCoach();
});
evalToggle.addEventListener('change', () => {
  evalOn = evalToggle.checked;
  writeSetting('evalbar', evalOn ? 'on' : 'off');
  renderEval();
});
$('game-over-close').addEventListener('click', dismissGameOver);
$('game-over-review').addEventListener('click', () => {
  dismissGameOver();
  if (reportOpen) selectTab('review');
  else openReport();
  $('tab-review').focus();
});
$('game-over-new').addEventListener('click', leaveGame);
warnToggle.addEventListener('change', () => {
  warnOn = warnToggle.checked;
  writeSetting('warning', warnOn ? 'on' : 'off');
});
$('warning-play').addEventListener('click', () => {
  if (!pending) return;
  const { from, to, promotion } = pending.move;
  pending = null;
  commitMove({ from, to, promotion });
});
$('warning-back').addEventListener('click', () => {
  pending = null;
  update();
});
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
$('import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const parsed = parsePgn(importText.value);
  if (parsed.error) {
    importError.textContent = parsed.error;
    return;
  }
  const color = $('import-color').value;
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
  hideStart();
  loadGame(parsed, color, record);
});
$('my-games').addEventListener('click', openGames);
// pagehide also fires when the tab closes or reloads; a page restored from the back/forward cache carries on with the same game id.
window.addEventListener('pagehide', saveUnfinished);
$('games-close').addEventListener('click', () => gamesDialog.close());
$('option-close').addEventListener('click', () => optionDialog.close());
$('option-show').addEventListener('click', () => {
  optionDialog.close();
  startPreview(detailsOption);
});
$('preview-back').addEventListener('click', stopPreview);
$('level').addEventListener('change', update);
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
  if (e.key === 'Escape' && !gameOverEl.hidden) {
    dismissGameOver();
    return;
  }
  if (e.key === 'Escape' && preview && !document.querySelector('dialog[open]')) {
    stopPreview();
    return;
  }
  const action = NAV_KEYS[e.key];
  if (!action || !startEl.hidden || pending || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select, textarea, input:not([type="checkbox"])')) return;
  e.preventDefault();
  navigate(action);
});

renderSoundButton();
warnToggle.checked = warnOn;
// Dev-only hook so browser checks can set up a position (promotion, check) without any UI for it.
if (import.meta.env.DEV) {
  window.chessCoach = {
    setPosition: (fen) => {
      hideStart();
      resetGame(new Chess(fen), new Chess(fen).turn());
    },
  };
}
gameView.inert = true;
renderProgress();
renderStartButton();
update();
renderCoach();
startDemo();
$('start-game').focus();
loadOpenings().then(() => {
  update();
  renderCoach();
  if (gamesDialog.open) renderGames();
});
