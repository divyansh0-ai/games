// Every sound is made with the Web Audio API, so there are no files to load.
// Browsers only allow sound after the player has touched the page, so the
// audio starts on the first tap (unlockAudio) and is quiet until then.

const MUTE_KEY = 'lightkeeper.muted.v1';

const readMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

let muted = readMuted();
let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let seaStarted = false;
// Rain heard over the sea in a storm: the sky asks for it with setWeather,
// and it starts with the rest of the audio on the first tap.
let rainWanted = false;
let rain: { source: AudioBufferSourceNode; level: GainNode } | null = null;
const listeners = new Set<() => void>();

export const isMuted = () => muted;

export const subscribeMuted = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const onVisibility = () => {
  if (!context) return;
  if (document.hidden || muted) void context.suspend();
  else void context.resume();
};

const audio = (): AudioContext | null => {
  if (muted || typeof AudioContext === 'undefined') return null;
  if (!context) {
    // Wait for the first tap: a context made earlier starts silenced, and
    // browsers warn about it.
    if ('userActivation' in navigator && !navigator.userActivation.hasBeenActive) return null;
    try {
      context = new AudioContext();
    } catch {
      return null;
    }
    master = context.createGain();
    master.gain.value = 0.85;
    // Keeps many sounds at once (a crowd of ship horns) from clipping.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(context.destination);
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (context.state === 'suspended') void context.resume();
  return context;
};

// Call from a tap or click: starts the audio and the sound of the sea.
export const unlockAudio = () => {
  const ctx = audio();
  if (ctx && master && !seaStarted) {
    seaStarted = true;
    startSea(ctx, master);
  }
  syncRain();
};

// Rain: white noise, band-passed to a hiss, swelling a little.
const syncRain = () => {
  if (!context || !master || muted) return;
  if (rainWanted && !rain) {
    const ctx = context;
    const source = ctx.createBufferSource();
    source.buffer = whiteNoise(ctx);
    source.loop = true;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 900;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 5200;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0001, ctx.currentTime);
    level.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 2);
    source.connect(high).connect(low).connect(level).connect(master);
    source.start();
    rain = { source, level };
  } else if (!rainWanted && rain) {
    const { source, level } = rain;
    rain = null;
    const t = context.currentTime;
    level.gain.cancelScheduledValues(t);
    level.gain.setValueAtTime(Math.max(0.0001, level.gain.value), t);
    level.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    source.stop(t + 0.85);
  }
};

// Turns the sound of rain on or off (for a stormy coast).
export const setWeather = (raining: boolean) => {
  rainWanted = raining;
  syncRain();
};

export const setMuted = (value: boolean) => {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Not remembered; the toggle still works for now.
  }
  if (value) {
    if (context) void context.suspend();
  } else {
    unlockAudio();
  }
  listeners.forEach((listener) => listener());
};

const whiteNoise = (ctx: AudioContext): AudioBuffer => {
  if (noise) return noise;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise = buffer;
  return buffer;
};

// Rumbling noise whose end meets its start, so it loops without a click.
const brownNoise = (ctx: AudioContext, seconds: number): AudioBuffer => {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  const first = data[0] ?? 0;
  const drift = (data[data.length - 1] ?? 0) - first;
  for (let i = 0; i < data.length; i++) {
    data[i] = (data[i] ?? 0) - (drift * i) / (data.length - 1);
  }
  return buffer;
};

// Waves rolling in: brown noise, low-passed, swelling every few seconds.
const startSea = (ctx: AudioContext, out: AudioNode) => {
  const source = ctx.createBufferSource();
  source.buffer = brownNoise(ctx, 7);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 480;
  filter.Q.value = 0.3;
  const swell = ctx.createGain();
  swell.gain.value = 0.55;
  const waves = ctx.createOscillator();
  waves.frequency.value = 0.12;
  const waveDepth = ctx.createGain();
  waveDepth.gain.value = 0.42;
  waves.connect(waveDepth).connect(swell.gain);
  const drift = ctx.createOscillator();
  drift.frequency.value = 0.053;
  const driftDepth = ctx.createGain();
  driftDepth.gain.value = 200;
  drift.connect(driftDepth).connect(filter.frequency);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, ctx.currentTime);
  level.gain.exponentialRampToValueAtTime(0.085, ctx.currentTime + 3);
  source.connect(filter).connect(swell).connect(level).connect(out);
  source.start();
  waves.start();
  drift.start();
};

type Tone = {
  type: OscillatorType;
  from: number;
  to: number;
  start: number;
  attack: number;
  decay: number;
  peak: number;
};

const tone = (ctx: AudioContext, out: AudioNode, { type, from, to, start, attack, decay, peak }: Tone) => {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + attack + decay);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + attack + decay + 0.05);
};

const hiss = (
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  duration: number,
  peak: number,
  frequency: number,
  q: number
) => {
  const source = ctx.createBufferSource();
  source.buffer = whiteNoise(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(out);
  source.start(start, Math.random() * 1.5);
  source.stop(start + duration + 0.05);
};

export type Click = 'place' | 'flip' | 'remove';

// A mirror lands with a glassy tock, flips with a swish, and sinks with a plop.
export const playClick = (kind: Click) => {
  const ctx = audio();
  if (!ctx || !master) return;
  const t = ctx.currentTime + 0.005;
  if (kind === 'place') {
    tone(ctx, master, { type: 'sine', from: 900, to: 620, start: t, attack: 0.004, decay: 0.13, peak: 0.3 });
    tone(ctx, master, { type: 'triangle', from: 1800, to: 1500, start: t, attack: 0.002, decay: 0.06, peak: 0.07 });
    hiss(ctx, master, t, 0.09, 0.1, 2400, 0.9);
  } else if (kind === 'flip') {
    tone(ctx, master, { type: 'sine', from: 640, to: 1000, start: t, attack: 0.004, decay: 0.1, peak: 0.24 });
    hiss(ctx, master, t, 0.14, 0.09, 3600, 1.3);
  } else {
    tone(ctx, master, { type: 'sine', from: 420, to: 180, start: t, attack: 0.004, decay: 0.15, peak: 0.3 });
    hiss(ctx, master, t, 0.08, 0.07, 900, 1);
  }
};

// Each ship's horn is a step of a pentatonic scale higher than the last, so
// ships lit together sound a chord.
const HORN_NOTES = [110, 130.81, 146.83, 164.81, 196, 220, 261.63, 293.66];

export const playHorn = (index: number) => {
  const ctx = audio();
  if (!ctx || !master) return;
  const t = ctx.currentTime + 0.01;
  const note = HORN_NOTES[index % HORN_NOTES.length] ?? 110;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 2.5;
  filter.frequency.setValueAtTime(350, t);
  filter.frequency.linearRampToValueAtTime(1100, t + 0.12);
  filter.frequency.linearRampToValueAtTime(600, t + 0.9);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.2, t + 0.09);
  gain.gain.setValueAtTime(0.2, t + 0.45);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
  filter.connect(gain).connect(master);
  const voices: Array<[number, number, number]> = [
    [1, -7, 0.55],
    [1, 6, 0.55],
    [1.5, 0, 0.22],
    [2, 3, 0.18],
  ];
  for (const [ratio, detune, level] of voices) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = note * ratio;
    osc.detune.value = detune;
    const voice = ctx.createGain();
    voice.gain.value = level;
    osc.connect(voice).connect(filter);
    osc.start(t);
    osc.stop(t + 1.1);
  }
};

// A bell: a sine with two quieter, inharmonic partials that ring out.
const bell = (ctx: AudioContext, out: AudioNode, frequency: number, start: number, peak: number) => {
  const partials: Array<[number, number, number]> = [
    [1, 1, 1.8],
    [2.76, 0.32, 0.8],
    [5.4, 0.12, 0.4],
  ];
  for (const [ratio, level, decay] of partials) {
    tone(ctx, out, {
      type: 'sine',
      from: frequency * ratio,
      to: frequency * ratio,
      start,
      attack: 0.004,
      decay,
      peak: peak * level,
    });
  }
};

// Every ship lit: bells rising up a major chord, with a shimmer.
export const playChime = () => {
  const ctx = audio();
  if (!ctx || !master) return;
  const t = ctx.currentTime + 0.03;
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, i) => {
    bell(ctx, master ?? ctx.destination, frequency, t + i * 0.09, 0.15 - i * 0.012);
  });
  hiss(ctx, master, t + 0.2, 0.9, 0.025, 7000, 0.7);
};

// A low brass note, for the pirates' warning.
const brass = (ctx: AudioContext, out: AudioNode, note: number, start: number, length: number, peak: number) => {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(280, start);
  filter.frequency.linearRampToValueAtTime(950, start + 0.07);
  filter.frequency.linearRampToValueAtTime(420, start + length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.05);
  gain.gain.setValueAtTime(peak, start + length * 0.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  filter.connect(gain).connect(out);
  for (const detune of [-8, 7]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = note;
    osc.detune.value = detune;
    osc.connect(filter);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }
};

// A pirate ship sees the light: a cannon shot, then a low "uh-oh" of two
// notes, the second a semitone down.
export const playCannon = () => {
  const ctx = audio();
  if (!ctx || !master) return;
  const t = ctx.currentTime + 0.01;
  tone(ctx, master, { type: 'sine', from: 150, to: 36, start: t, attack: 0.004, decay: 0.6, peak: 0.6 });
  tone(ctx, master, { type: 'triangle', from: 95, to: 42, start: t, attack: 0.003, decay: 0.32, peak: 0.25 });
  hiss(ctx, master, t, 0.75, 0.45, 240, 0.6);
  hiss(ctx, master, t, 0.07, 0.22, 2300, 0.8);
  brass(ctx, master, 146.83, t + 0.32, 0.3, 0.13);
  brass(ctx, master, 138.59, t + 0.62, 0.55, 0.13);
};

// Thunder after lightning: a crack, then a long low rumble that rolls away.
export const playThunder = () => {
  const ctx = audio();
  if (!ctx || !master) return;
  const t = ctx.currentTime + 0.35 + Math.random() * 0.7;
  const source = ctx.createBufferSource();
  source.buffer = whiteNoise(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(90, t + 2.6);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.5, t + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.22, t + 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  source.connect(filter).connect(gain).connect(master);
  source.start(t, Math.random());
  source.stop(t + 3.3);
  tone(ctx, master, { type: 'sine', from: 62, to: 34, start: t, attack: 0.08, decay: 2.2, peak: 0.28 });
};

// A short buzz on phones that support it.
export const buzz = (pattern: number | number[]) => {
  try {
    // Browsers refuse (and complain) until the player has touched the page.
    if ('userActivation' in navigator && !navigator.userActivation.hasBeenActive) return;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    // Some browsers refuse without a recent tap; that's fine.
  }
};
