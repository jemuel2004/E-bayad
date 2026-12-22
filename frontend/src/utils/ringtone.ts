/**
 * Tiny Web Audio ringtones (no audio files to ship or license). Browsers
 * may block sound until the person has interacted with the page once -
 * that failure is silent and the on-screen call UI still works.
 */
type Pattern = "incoming" | "outgoing";

let ctx: AudioContext | null = null;
let timer: number | undefined;

function audioContext(): AudioContext | null {
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = ctx ?? new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function beep(audio: AudioContext, frequency: number, start: number, duration: number, volume: number) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.setValueAtTime(volume, start + duration - 0.05);
  gain.gain.linearRampToValueAtTime(0, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playOnce(pattern: Pattern) {
  const audio = audioContext();
  if (!audio) return;
  const t = audio.currentTime + 0.02;
  if (pattern === "incoming") {
    beep(audio, 880, t, 0.18, 0.12);
    beep(audio, 660, t + 0.22, 0.18, 0.12);
    beep(audio, 880, t + 0.6, 0.18, 0.12);
    beep(audio, 660, t + 0.82, 0.18, 0.12);
  } else {
    beep(audio, 440, t, 0.9, 0.05);
  }
}

export function startRingtone(pattern: Pattern) {
  stopRingtone();
  playOnce(pattern);
  timer = window.setInterval(() => playOnce(pattern), pattern === "incoming" ? 2200 : 3000);
}

export function stopRingtone() {
  if (timer !== undefined) {
    window.clearInterval(timer);
    timer = undefined;
  }
}
