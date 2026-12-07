export function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const tokens = line.split(' ');
  const info = { multipv: 1, depth: 0, scoreCp: null, mate: null, pv: [] };
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth') info.depth = Number(tokens[++i]);
    else if (t === 'multipv') info.multipv = Number(tokens[++i]);
    else if (t === 'score') {
      const kind = tokens[++i];
      const value = Number(tokens[++i]);
      if (kind === 'cp') info.scoreCp = value;
      else if (kind === 'mate') info.mate = value;
    } else if (t === 'pv') {
      info.pv = tokens.slice(i + 1);
      break;
    }
  }
  return info;
}

const SEARCH_TIMEOUT = 15000;

export function createEngine(url = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`) {
  let worker;
  let listener = null;
  let fail = null;
  let recovery = null;
  let searching = false;

  const waitFor = (command, reply) =>
    new Promise((resolve) => {
      listener = (line) => {
        if (line.startsWith(reply)) resolve();
      };
      worker.postMessage(command);
    });

  function boot() {
    worker?.terminate();
    worker = new Worker(url);
    worker.onmessage = (e) => listener?.(String(e.data));
    worker.onerror = (e) => fail?.(new Error(e.message || 'Engine failed to load'));
    return (async () => {
      await waitFor('uci', 'uciok');
      await waitFor('isready', 'readyok');
    })();
  }

  const started = new Promise((resolve, reject) => {
    fail = reject;
    boot().then(() => {
      fail = null;
      resolve();
    });
  });

  // Stockfish can crash or hang on some positions. The running command is then rejected and a fresh
  // worker is started, which later queued requests wait for. A failed restart is not retried here;
  // the next command times out and restarts it, so a broken engine cannot loop.
  function guarded(run, restart = true) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail?.(new Error('Engine timed out')), SEARCH_TIMEOUT);
      fail = (error) => {
        clearTimeout(timer);
        fail = null;
        listener = null;
        searching = false;
        recovery = restart ? guarded(boot, false).catch(() => {}) : null;
        reject(error);
      };
      run().then((value) => {
        clearTimeout(timer);
        fail = null;
        resolve(value);
      });
    });
  }

  let queue = started;

  function enqueue(task) {
    const result = queue.then(() => started).then(task);
    queue = result.catch(() => recovery);
    return result;
  }

  function runSearch(fen, depth, multipv, moves) {
    return new Promise((resolve) => {
      const lines = new Map();
      listener = (line) => {
        const info = parseInfo(line);
        if (info) {
          lines.set(info.multipv, info);
        } else if (line.startsWith('bestmove')) {
          searching = false;
          resolve(
            [...lines.values()]
              .sort((a, b) => a.multipv - b.multipv)
              .map(({ pv, scoreCp, mate, depth }) => ({ move: pv[0], scoreCp, mate, pv, depth })),
          );
        }
      };
      searching = true;
      worker.postMessage(`setoption name MultiPV value ${multipv}`);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${depth}${moves?.length ? ` searchmoves ${moves.join(' ')}` : ''}`);
    });
  }

  return {
    ready: started,
    // Requests are chained so each search's output is collected only by its own listener.
    // cancelled lets a caller drop a queued search that is no longer wanted before it starts.
    // moves limits the search to those UCI moves (searchmoves).
    analyse(fen, { depth = 10, multipv = 1, moves, cancelled } = {}) {
      return enqueue(() => (cancelled?.() ? [] : guarded(() => runSearch(fen, depth, multipv, moves))));
    },
    stop() {
      if (searching) worker.postMessage('stop');
    },
    newGame() {
      enqueue(() =>
        guarded(() => {
          worker.postMessage('ucinewgame');
          return waitFor('isready', 'readyok');
        }),
      ).catch(() => {});
    },
  };
}
