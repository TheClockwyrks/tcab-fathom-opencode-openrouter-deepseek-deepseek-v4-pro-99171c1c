let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
  }
  if (ctx.state === "suspended") {
    ctx.resume();
  }
  return ctx;
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMute(): boolean {
  muted = !muted;
  return muted;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  volume: number = 0.15,
  ramp: boolean = true
): void {
  if (muted) return;
  try {
    const ac = getCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    gain.gain.setValueAtTime(volume, ac.currentTime);
    if (ramp) {
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    }
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration);
  } catch {}
}

function playNoise(duration: number, volume: number = 0.08): void {
  if (muted) return;
  try {
    const ac = getCtx();
    const bufferSize = ac.sampleRate * duration;
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
    }
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, ac.currentTime);
    source.connect(gain);
    gain.connect(ac.destination);
    source.start();
  } catch {}
}

export function playEat(): void {
  playTone(880, 0.08, "sine", 0.12);
  setTimeout(() => playTone(1100, 0.06, "sine", 0.1), 40);
}

export function playSonar(): void {
  const freq = 400;
  playTone(freq, 0.15, "sine", 0.12);
  setTimeout(() => playTone(freq * 1.5, 0.1, "sine", 0.1), 50);
  playNoise(0.12, 0.04);
}

export function playInk(): void {
  playNoise(0.3, 0.1);
  playTone(80, 0.25, "sawtooth", 0.08);
}

export function playPredatorPing(): void {
  playTone(600, 0.12, "sine", 0.08);
  playTone(800, 0.08, "sine", 0.06);
}

export function playFlare(): void {
  playNoise(0.3, 0.08);
  playTone(200, 0.5, "sawtooth", 0.06);
  setTimeout(() => playTone(300, 0.2, "sine", 0.08), 100);
}

export function playCaught(): void {
  playTone(150, 0.3, "sawtooth", 0.2);
  playTone(80, 0.5, "square", 0.15);
  playNoise(0.4, 0.1);
}

export function playDescend(): void {
  playTone(440, 0.15, "sine", 0.12);
  setTimeout(() => playTone(660, 0.15, "sine", 0.12), 100);
  setTimeout(() => playTone(880, 0.2, "sine", 0.15), 200);
}

export function playDetection(): void {
  playTone(1200, 0.1, "square", 0.1);
  playTone(800, 0.15, "sawtooth", 0.08);
  playNoise(0.15, 0.06);
}

export function ensureAudioContext(): void {
  getCtx();
}