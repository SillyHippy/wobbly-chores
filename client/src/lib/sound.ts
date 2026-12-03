// Tiny synth SFX engine — no audio files, no network, no licensing.
// One AudioContext, one master gain, one mute flag in localStorage.
//
// iOS/Safari only allows audio after a user gesture, so call `primeAudio()`
// from the first tap (screens do this on mount + on the first pointerdown).

export type SoundName =
  | 'tap'
  | 'step'
  | 'approve'
  | 'coin'
  | 'rare'
  | 'skeleton'
  | 'checkin'
  | 'evolve'
  | 'error'
  | 'whoosh';

export type PlayableSound = SoundName | 'coin_land' | 'draw_reveal' | 'code_found' | 'soft_notify' | 'checkin_soft';

const MUTE_KEY = 'kc.muted';
const MUTE_EVENT = 'kc:muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

let muted = readMuted();

export function isMuted(): boolean {
  return muted;
}

/** Device speech only. No network, no third-party voice. Mute wins. */
export function speakStep(text: string): void {
  const synth = window.speechSynthesis;
  if (!synth || muted || !text.trim()) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.95;
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel();
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (master && ctx) {
    master.gain.setTargetAtTime(next ? 0 : 0.5, ctx.currentTime, 0.02);
  }
  window.dispatchEvent(new CustomEvent(MUTE_EVENT, { detail: next }));
}

export function toggleMute(): boolean {
  setMuted(!muted);
  if (!muted) playSound('tap');
  return muted;
}

export function onMuteChange(fn: (muted: boolean) => void): () => void {
  const handler = (e: Event) => fn(Boolean((e as CustomEvent).detail));
  window.addEventListener(MUTE_EVENT, handler);
  return () => window.removeEventListener(MUTE_EVENT, handler);
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx) return ctx;
  const Ctor =
    (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return ctx;
  } catch {
    return null;
  }
}

/** Resume the context inside a gesture. Safe to call as often as you like. */
export function primeAudio(): void {
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
}

interface ToneOptions {
  freq: number;
  /** Glide target — omit for a steady pitch. */
  to?: number;
  type?: OscillatorType;
  at?: number;
  dur?: number;
  gain?: number;
  attack?: number;
  release?: number;
}

function tone(c: AudioContext, out: GainNode, opts: ToneOptions): void {
  const {
    freq,
    to,
    type = 'sine',
    at = 0,
    dur = 0.16,
    gain = 0.14,
    attack = 0.006,
    release = 0.06
  } = opts;
  const start = c.currentTime + at;
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), start);
  if (to && to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur + release);
  osc.connect(env);
  env.connect(out);
  osc.start(start);
  osc.stop(start + dur + release + 0.02);
}

function sparkle(c: AudioContext, out: GainNode, at: number, gain = 0.05): void {
  const len = Math.floor(c.sampleRate * 0.12);
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
  }
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 4200;
  const env = c.createGain();
  env.gain.value = gain;
  src.connect(filter);
  filter.connect(env);
  env.connect(out);
  src.start(c.currentTime + at);
}

const ALIASES: Record<string, SoundName> = {
  coin_land: 'coin',
  draw_reveal: 'rare',
  code_found: 'rare',
  soft_notify: 'error',
  checkin_soft: 'checkin'
};

/** Play one of the product's sound bites. No-ops when muted or unsupported. */
export function playSound(name: PlayableSound): void {
  if (muted) return;
  const c = audio();
  if (!c || !master) return;
  if (c.state === 'suspended') void c.resume();
  const key: SoundName = ALIASES[name] ?? (name as SoundName);
  const bus = master;

  try {
    switch (key) {
      case 'tap':
        tone(c, bus, { freq: 540, to: 470, type: 'triangle', dur: 0.05, gain: 0.1, release: 0.03 });
        break;
      case 'step':
        tone(c, bus, { freq: 620, to: 700, type: 'sine', dur: 0.09, gain: 0.07, release: 0.08 });
        tone(c, bus, { freq: 930, type: 'sine', at: 0.02, dur: 0.06, gain: 0.03 });
        break;
      case 'coin':
        tone(c, bus, { freq: 988, type: 'triangle', dur: 0.07, gain: 0.1 });
        tone(c, bus, { freq: 1319, type: 'triangle', at: 0.07, dur: 0.12, gain: 0.09 });
        break;
      case 'approve': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          tone(c, bus, { freq: f, type: 'triangle', at: i * 0.085, dur: 0.16, gain: 0.1 });
          tone(c, bus, { freq: f * 2, type: 'sine', at: i * 0.085, dur: 0.1, gain: 0.03 });
        });
        sparkle(c, bus, 0.3, 0.035);
        break;
      }
      case 'checkin':
        tone(c, bus, { freq: 392, to: 523.25, type: 'sine', dur: 0.12, gain: 0.1 });
        tone(c, bus, { freq: 659.25, type: 'triangle', at: 0.12, dur: 0.16, gain: 0.08 });
        break;
      case 'rare': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((f, i) => {
          tone(c, bus, { freq: f, type: 'sine', at: i * 0.06, dur: 0.22, gain: 0.08 });
        });
        sparkle(c, bus, 0.05, 0.05);
        sparkle(c, bus, 0.24, 0.04);
        tone(c, bus, { freq: 1567.98, type: 'sine', at: 0.34, dur: 0.3, gain: 0.04 });
        break;
      }
      case 'evolve':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(c, bus, { freq: f, to: f * 1.01, type: 'triangle', at: i * 0.09, dur: 0.25, gain: 0.09 });
        });
        sparkle(c, bus, 0.1, 0.04);
        break;
      case 'skeleton':
        tone(c, bus, { freq: 196, to: 130, type: 'square', dur: 0.22, gain: 0.05 });
        tone(c, bus, { freq: 146, to: 98, type: 'sawtooth', at: 0.16, dur: 0.3, gain: 0.03 });
        break;
      case 'whoosh':
        tone(c, bus, { freq: 700, to: 220, type: 'sine', dur: 0.3, gain: 0.05 });
        sparkle(c, bus, 0.02, 0.02);
        break;
      case 'error':
        tone(c, bus, { freq: 320, to: 260, type: 'sine', dur: 0.12, gain: 0.07 });
        tone(c, bus, { freq: 250, to: 210, type: 'sine', at: 0.13, dur: 0.16, gain: 0.05 });
        break;
      default:
        tone(c, bus, { freq: 520, type: 'sine', dur: 0.08, gain: 0.07 });
    }
  } catch {
    /* audio is decoration — never break a tap */
  }
}

/** Convenience: play a bite and swallow errors when the user disabled audio. */
export const sfx = playSound;