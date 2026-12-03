// Every sound is made here with Web Audio: no files to download. Nothing
// plays until the player taps (browsers require that), and a mute setting is
// kept in the browser.

const KEY = 'lightkeeper.muted.v1';

const readMuted = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

let muted = readMuted();
let context: AudioContext | null = null;
let output: GainNode | null = null;
let seaStarted = false;

export const isMuted = () => muted;

export const setMuted = (next: boolean) => {
  muted = next;
  try {
    localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    // Storage can be blocked; the setting then lasts for this visit only.
  }
  if (!context) return;
  if (next) void context.suspend();
  else void context.resume();
};

const audio = () => {
  if (muted || typeof AudioContext === 'undefined') return null;
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = 0.8;
    output.connect(context.destination);
    document.addEventListener('visibilitychange', () => {
      if (!context) return;
      if (document.hidden) void context.suspend();
      else if (!muted) void context.resume();
    });
  }
  if (context.state === 'suspended') void context.resume();
  if (!output) return null;
  startSea(context, output);
  return { context, output };
};

// The sea: soft filtered noise that swells and falls.
const startSea = (ctx: AudioContext, out: GainNode) => {
  if (seaStarted) return;
  seaStarted = true;
  const length = ctx.sampleRate * 4;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    // Brown noise: each sample drifts from the one before.
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  const swell = ctx.createOscillator();
  swell.frequency.value = 0.09;
  const depth = ctx.createGain();
  depth.gain.value = 0.03;
  swell.connect(depth).connect(gain.gain);
  source.connect(filter).connect(gain).connect(out);
  source.start();
  swell.start();
};

type Tone = {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  slideTo?: number;
  delay?: number;
  attack?: number;
  lowpass?: number;
};

const tone = (sound: { context: AudioContext; output: GainNode }, t: Tone) => {
  const { context: ctx, output: out } = sound;
  const start = ctx.currentTime + (t.delay ?? 0);
  const end = start + t.duration;
  const osc = ctx.createOscillator();
  osc.type = t.type ?? 'sine';
  osc.frequency.setValueAtTime(t.frequency, start);
  if (t.slideTo) osc.frequency.exponentialRampToValueAtTime(t.slideTo, end);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(t.volume ?? 0.15, start + (t.attack ?? 0.008));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  if (t.lowpass) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = t.lowpass;
    osc.connect(filter).connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(out);
  osc.start(start);
  osc.stop(end + 0.05);
};

const buzz = (ms: number) => {
  try {
    if ('userActivation' in navigator && !navigator.userActivation.hasBeenActive) return;
    if ('vibrate' in navigator) navigator.vibrate(ms);
  } catch {
    // Some browsers refuse vibration; it is only a nicety.
  }
};

export const sfx = {
  place() {
    buzz(8);
    const a = audio();
    if (!a) return;
    tone(a, { frequency: 660, slideTo: 990, duration: 0.14, volume: 0.16 });
    tone(a, { frequency: 1980, duration: 0.09, volume: 0.04, delay: 0.02 });
  },
  flip() {
    buzz(8);
    const a = audio();
    if (!a) return;
    tone(a, { frequency: 990, slideTo: 740, duration: 0.12, type: 'triangle', volume: 0.12 });
  },
  remove() {
    buzz(6);
    const a = audio();
    if (!a) return;
    tone(a, { frequency: 480, slideTo: 240, duration: 0.14, volume: 0.12 });
  },
  build() {
    buzz(6);
    const a = audio();
    if (!a) return;
    tone(a, { frequency: 520, duration: 0.08, type: 'triangle', volume: 0.1 });
  },
  // A ship's horn when the light reaches it.
  horn() {
    const a = audio();
    if (!a) return;
    for (const frequency of [116, 174]) {
      tone(a, { frequency, duration: 0.6, type: 'sawtooth', volume: 0.05, attack: 0.07, lowpass: 640 });
    }
  },
  // Every ship lit. A perfect solve adds a top note.
  solved(perfect: boolean) {
    buzz(perfect ? 30 : 18);
    const a = audio();
    if (!a) return;
    const notes = perfect ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((frequency, i) => {
      tone(a, { frequency, duration: 0.7, type: 'triangle', volume: 0.12, delay: i * 0.1 });
      tone(a, { frequency: frequency * 2, duration: 0.5, volume: 0.03, delay: i * 0.1 + 0.02 });
    });
  },
};
