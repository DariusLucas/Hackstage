import type { PrizeTier } from "./wheelConfig";

const MUTE_KEY = "pulse.wheel.muted";

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

function ensureContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!ctx) ctx = new AudioCtor();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ac: AudioContext): AudioBuffer | null {
  try {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const length = Math.max(1, Math.floor(ac.sampleRate * 0.025));
    const buf = ac.createBuffer(1, length, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  } catch {
    return null;
  }
}

export function getWheelMuted(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setWheelMuted(muted: boolean): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

export function unlockWheelAudio(): void {
  if (getWheelMuted()) return;
  ensureContext();
}

export function playCharge(): void {
  if (getWheelMuted()) return;
  const ac = ensureContext();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  } catch {
    // Ignore Web Audio failures in restricted environments.
  }
}

export function playPegTick(speedNorm: number, highRarity: boolean): void {
  if (getWheelMuted()) return;
  const ac = ensureContext();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const speed = Math.min(1, Math.max(0, speedNorm));

    // Tiny bandpassed noise click for the physical flapper snap.
    const buf = getNoiseBuffer(ac);
    if (buf) {
      const src = ac.createBufferSource();
      src.buffer = buf;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1600 + speed * 900, now);
      filter.Q.setValueAtTime(2.4, now);
      const nGain = ac.createGain();
      nGain.gain.setValueAtTime(0.04 + speed * 0.025, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ac.destination);
      src.start(now);
      src.stop(now + 0.015);
    }

    // Crisp pitched peg knock.
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    const baseHz = 640 + speed * 320;
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.45, now + 0.028);
    gain.gain.setValueAtTime(0.055 + speed * 0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.034);

    // Extra shimmer overtone while passing rare / epic / legendary wedges.
    if (highRarity) {
      const hi = ac.createOscillator();
      const hiGain = ac.createGain();
      hi.type = "sine";
      hi.frequency.setValueAtTime(1480, now);
      hiGain.gain.setValueAtTime(0.024, now);
      hiGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      hi.connect(hiGain);
      hiGain.connect(ac.destination);
      hi.start(now);
      hi.stop(now + 0.048);
    }
  } catch {
    // Ignore Web Audio failures.
  }
}

export function playWinFanfare(tier: PrizeTier): void {
  if (getWheelMuted()) return;
  const ac = ensureContext();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const notes =
      tier === "legendary" || tier === "epic"
        ? [523.25, 659.25, 783.99, 987.77, 1174.66]
        : tier === "rare"
          ? [523.25, 659.25, 783.99, 1046.5]
          : [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.07;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = tier === "legendary" || tier === "epic" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });

    if (tier === "legendary" || tier === "epic") {
      // Warm bass bloom + bright bell chime on top wins.
      const bass = ac.createOscillator();
      const bassGain = ac.createGain();
      bass.type = "sine";
      bass.frequency.setValueAtTime(130.81, now);
      bassGain.gain.setValueAtTime(0.001, now);
      bassGain.gain.linearRampToValueAtTime(0.11, now + 0.04);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      bass.connect(bassGain);
      bassGain.connect(ac.destination);
      bass.start(now);
      bass.stop(now + 0.6);

      const bellStart = now + 0.28;
      const bell = ac.createOscillator();
      const bellGain = ac.createGain();
      bell.type = "sine";
      bell.frequency.setValueAtTime(1567.98, bellStart);
      bellGain.gain.setValueAtTime(0.001, bellStart);
      bellGain.gain.linearRampToValueAtTime(0.075, bellStart + 0.012);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, bellStart + 0.5);
      bell.connect(bellGain);
      bellGain.connect(ac.destination);
      bell.start(bellStart);
      bell.stop(bellStart + 0.52);
    }
  } catch {
    // Ignore Web Audio failures.
  }
}
