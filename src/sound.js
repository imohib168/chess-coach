let ctx = null;
let master = null;
let noise = null;

export function soundFor(move, chess) {
  if (chess.isGameOver()) return 'gameEnd';
  if (chess.inCheck()) return 'check';
  if (move.flags.includes('p')) return 'promotion';
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  if (move.flags.includes('c') || move.flags.includes('e')) return 'capture';
  return 'move';
}

// Browsers keep audio suspended until a user gesture, so the context is only created and resumed from one.
export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {
    ctx = null;
  }
}

export function playSound(name) {
  if (!ctx) return;
  // A context created in this same gesture only reports running after resume settles.
  ctx.resume().then(() => SOUNDS[name](ctx.currentTime + 0.01)).catch(() => {});
}

function noiseBuffer() {
  if (!noise) {
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.1), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function envelope(at, peak, length) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(master);
  return gain;
}

function knock(at, { pitch = 1, peak = 0.5 } = {}) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer();
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1500 * pitch;
  filter.Q.value = 3;
  source.connect(filter).connect(envelope(at, peak, 0.05));
  source.start(at);
  source.stop(at + 0.08);

  const body = ctx.createOscillator();
  body.frequency.setValueAtTime(240 * pitch, at);
  body.frequency.exponentialRampToValueAtTime(120 * pitch, at + 0.08);
  body.connect(envelope(at, peak * 0.8, 0.09));
  body.start(at);
  body.stop(at + 0.1);
}

function tone(at, frequency, length, peak) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(master);
  osc.connect(gain);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const SOUNDS = {
  move: (t) => knock(t),
  capture: (t) => {
    knock(t, { pitch: 0.8, peak: 0.7 });
    knock(t + 0.05, { pitch: 1.15, peak: 0.35 });
  },
  castle: (t) => {
    knock(t);
    knock(t + 0.11, { pitch: 0.9 });
  },
  check: (t) => {
    knock(t);
    tone(t + 0.02, 880, 0.22, 0.12);
    tone(t + 0.02, 1320, 0.18, 0.04);
  },
  promotion: (t) => {
    knock(t);
    tone(t + 0.03, 659, 0.15, 0.1);
    tone(t + 0.12, 988, 0.18, 0.1);
  },
  gameEnd: (t) => {
    knock(t);
    tone(t + 0.05, 523, 0.5, 0.1);
    tone(t + 0.15, 659, 0.5, 0.09);
    tone(t + 0.25, 784, 0.6, 0.09);
  },
};
