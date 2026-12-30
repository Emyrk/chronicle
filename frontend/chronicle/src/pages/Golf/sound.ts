import type { Club } from "./course";

const preference = "golf.muted";
export function readMuted() {
  try {
    return localStorage.getItem(preference) === "true";
  } catch {
    return false;
  }
}

// Club head and face resonances in Hz, body decay and swing time in seconds.
const clubs = {
  Putter: { body: 560, face: 1680, decay: 0.005, swing: 0.016, level: 0.25 },
  Wedge: { body: 830, face: 3620, decay: 0.006, swing: 0.035, level: 0.33 },
  "7-iron": { body: 690, face: 2860, decay: 0.008, swing: 0.046, level: 0.37 },
  Driver: { body: 390, face: 2180, decay: 0.012, swing: 0.06, level: 0.42 },
};

export class GolfSound {
  private context?: AudioContext;
  private lastBounce = -Infinity;
  muted = readMuted();

  // Only called from a player gesture. Audio must never block a shot.
  unlock() {
    if (this.muted) return;
    try {
      this.context ??= new AudioContext({ latencyHint: "interactive" });
      if (this.context.state !== "running")
        void this.context.resume().catch(() => {});
    } catch {
      // Audio may be unavailable or disabled by the browser.
    }
  }

  toggle() {
    this.muted = !this.muted;
    if (this.muted) this.dispose();
    else this.unlock();
    try {
      localStorage.setItem(preference, String(this.muted));
    } catch {
      // Keep the setting for this game if storage is unavailable.
    }
    return this.muted;
  }

  dispose() {
    void this.context?.close().catch(() => {});
    this.context = undefined;
    this.lastBounce = -Infinity;
  }

  // Short one-shot voices. Noise uses a band-pass sweep for air and steam.
  private voice(
    hz: number,
    end: number,
    duration: number,
    gain: number,
    delay = 0,
    noise = false,
  ) {
    const ctx = this.context;
    if (!ctx || ctx.state === "closed") return;
    const start = ctx.currentTime + delay;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(
      gain,
      start + (noise ? duration * 0.28 : 0.002),
    );
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    envelope.connect(ctx.destination);
    let source: AudioScheduledSourceNode;
    let frequency: AudioParam;
    if (noise) {
      const buffer = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * duration),
        ctx.sampleRate,
      );
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const air = ctx.createBufferSource();
      air.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      air.connect(filter).connect(envelope);
      source = air;
      frequency = filter.frequency;
    } else {
      const tone = ctx.createOscillator();
      tone.connect(envelope);
      source = tone;
      frequency = tone.frequency;
    }
    frequency.setValueAtTime(hz, start);
    frequency.exponentialRampToValueAtTime(end, start + duration);
    source.start(start);
    source.stop(start + duration);
  }

  strike(club: Club, power: number) {
    const ctx = this.context;
    if (!ctx || ctx.state === "closed") return;
    const { body, face, decay, swing, level } = clubs[club];
    const force = Math.sqrt(power / 100);
    this.voice(
      420,
      2200,
      swing * 2,
      force * (club === "Putter" ? 0.07 : 0.24),
      0,
      true,
    );

    // A sharp compression click dies away first, leaving the hollow knock
    // of the head. Vary the contact point slightly from strike to strike.
    const buffer = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * decay * 7),
      ctx.sampleRate,
    );
    const data = buffer.getChannelData(0);
    const tuning = 0.98 + Math.random() * 0.04;
    const hardness = (club === "Putter" ? 0.45 : 0.85) * (0.4 + 0.6 * force);
    let peak = 0;
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      const phase = 2 * Math.PI * t * tuning;
      const noise = Math.random() * 2 - 1;
      const click = (noise - previous) * Math.exp(-t / 0.0015);
      previous = noise;
      const shell =
        Math.sin(phase * body) + 0.55 * Math.sin(phase * body * 1.73);
      const snap = Math.sin(phase * face) + 0.4 * Math.sin(phase * face * 1.41);
      data[i] =
        Math.min(1, t / 0.00025) *
        ((shell + noise * 0.35) * Math.exp(-t / decay) +
          hardness * (click + snap * Math.exp(-t / (decay * 0.46))));
      peak = Math.max(peak, Math.abs(data[i]));
    }
    const gain = (level * (0.16 + 0.84 * force)) / peak;
    for (let i = 0; i < data.length; i++) data[i] *= gain;
    const strike = ctx.createBufferSource();
    strike.buffer = buffer;
    strike.connect(ctx.destination);
    strike.start(ctx.currentTime + swing);
    this.lastBounce = ctx.currentTime + swing;
  }

  bounce(speed: number) {
    const now = this.context?.currentTime;
    if (now === undefined || speed < 1 || now - this.lastBounce < 0.085) return;
    this.lastBounce = now;
    const level = Math.min(1, Math.sqrt(speed / 12));
    this.voice(330, 135, 0.075, level * 0.15);
    this.voice(2300, 700, 0.045, level * 0.22, 0, true);
  }

  finish(result: "ready" | "lost" | "lava" | "sunk") {
    if (result === "sunk") {
      // Hollow cup and two progressively softer rattles against its sides.
      this.voice(640, 245, 0.16, 0.2);
      this.voice(1530, 1450, 0.19, 0.09);
      this.voice(860, 680, 0.11, 0.12, 0.074);
      this.voice(540, 390, 0.15, 0.08, 0.133);
    } else if (result === "lava") {
      this.voice(3300, 520, 0.62, 0.23, 0, true);
      this.voice(214, 62, 0.28, 0.15);
    } else if (result === "lost") {
      this.voice(420, 85, 0.44, 0.11);
    }
  }
}
