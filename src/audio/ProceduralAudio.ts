import type { TypedEventBus } from '../core/eventBus';
import type { DayPhase, GameState } from '../core/types';

const MASTER_GAIN = 0.55;

// D minor / A minor 1970s classical vinyl arpeggio frequencies (Hz)
const VINYL_PROGRESSION: ReadonlyArray<readonly number[]> = [
  [146.83, 220.0, 261.63, 293.66, 349.23, 293.66], // Dm
  [130.81, 196.0, 261.63, 329.63, 392.0, 329.63], // C
  [116.54, 174.61, 233.08, 293.66, 349.23, 293.66], // Bb
  [110.0, 164.81, 220.0, 277.18, 329.63, 277.18] // A7
];

export class ProceduralAudio {
  private readonly bus: TypedEventBus;
  private readonly unsubs: Array<() => void> = [];
  private readonly gestureCleanups: Array<() => void> = [];

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private vinylBus: BiquadFilterNode | null = null;
  private vinylCrackleGain: GainNode | null = null;
  private vinylCrackleSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private vinylTimer: ReturnType<typeof setInterval> | null = null;
  private vinylStep = 0;
  private heartbeatTimeout: ReturnType<typeof setTimeout> | null = null;

  private muted = false;
  private disposed = false;

  // Tracked state for continuous ambience (updated both via events and update(state))
  private started = false;
  private alive = true;
  private phase: DayPhase = 'DAWN';
  private generatorRunning = true;
  private turntablePlaying = false;
  private sanity = 82;

  constructor(bus: TypedEventBus) {
    this.bus = bus;
    this.bindGestureUnlock();
    this.bindBusEvents();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, now, 0.03);
    }
    this.syncContinuousAmbience();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(state: GameState): void {
    if (this.disposed) return;
    this.started = state.started;
    this.alive = state.survival.alive;
    this.phase = state.time.phase;
    this.generatorRunning = state.house.generatorRunning;
    this.turntablePlaying = state.house.turntablePlaying;
    this.sanity = state.survival.sanity;
    this.syncContinuousAmbience();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;

    for (const cleanup of this.gestureCleanups) {
      cleanup();
    }
    this.gestureCleanups.length = 0;

    if (this.vinylTimer !== null) {
      clearInterval(this.vinylTimer);
      this.vinylTimer = null;
    }

    if (this.heartbeatTimeout !== null) {
      clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }

    try {
      this.windSource?.stop();
    } catch {
      // Ignore already stopped nodes
    }
    try {
      this.windLfo?.stop();
    } catch {
      // Ignore
    }
    try {
      this.vinylCrackleSource?.stop();
    } catch {
      // Ignore
    }

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private getAudioContextConstructor(): (new () => AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            if (!this.disposed) this.syncContinuousAmbience();
          })
          .catch(() => {});
      }
      return this.ctx;
    }

    const Ctor = this.getAudioContextConstructor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : MASTER_GAIN;
      this.masterGain.connect(ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(ctx, 2.5);
      this.setupWindLoop(ctx);
      this.setupVinylSystem(ctx);

      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (!this.disposed) this.syncContinuousAmbience();
          })
          .catch(() => {});
      }

      this.syncContinuousAmbience();
      return ctx;
    } catch {
      return null;
    }
  }

  private bindGestureUnlock(): void {
    if (typeof window === 'undefined') return;
    const unlock = (): void => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running') {
        for (const cleanup of this.gestureCleanups) {
          cleanup();
        }
        this.gestureCleanups.length = 0;
      }
    };

    const events = ['pointerdown', 'keydown', 'click'] as const;
    for (const type of events) {
      window.addEventListener(type, unlock, { passive: true });
      this.gestureCleanups.push(() => window.removeEventListener(type, unlock));
    }
  }

  private bindBusEvents(): void {
    this.unsubs.push(
      this.bus.on('ui:startRequested', () => {
        this.started = true;
        this.alive = true;
        this.ensureContext();
        this.syncContinuousAmbience();
      }),
      this.bus.on('ui:restartRequested', () => {
        this.started = true;
        this.alive = true;
        this.sanity = 82;
        this.phase = 'DAWN';
        this.turntablePlaying = false;
        this.syncContinuousAmbience();
      }),
      this.bus.on('time:phaseChanged', (payload) => {
        this.phase = payload.phase;
        this.playPhaseChord(payload.phase);
        this.syncContinuousAmbience();
      }),
      this.bus.on('house:generatorStateChanged', (payload) => {
        this.generatorRunning = payload.running;
        this.syncContinuousAmbience();
      }),
      this.bus.on('house:turntableToggled', (payload) => {
        this.turntablePlaying = payload.playing;
        this.syncContinuousAmbience();
      }),
      this.bus.on('survival:changed', (payload) => {
        this.sanity = payload.sanity;
        this.syncHeartbeat();
      }),
      this.bus.on('survival:gameOver', () => {
        this.alive = false;
        this.syncContinuousAmbience();
      }),
      this.bus.on('vampire:rockThrown', () => {
        this.playRockThud();
      }),
      this.bus.on('combat:stakeDriven', () => {
        this.playStakeHammer();
      }),
      this.bus.on('combat:pistolFired', () => {
        this.playPistolCrack();
      }),
      this.bus.on('house:doorToggled', (payload) => {
        this.playIronBarClank(payload.barred);
      }),
      this.bus.on('vampire:sunBurn', () => {
        this.playSunBurnHiss();
      }),
      this.bus.on('vampire:taunt', () => {
        this.playCortmanSting();
      })
    );
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createCrackleBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      // Sparse subtle vinyl surface dust pops
      data[i] = Math.random() < 0.0022 ? (Math.random() * 2 - 1) * 0.75 : (Math.random() * 2 - 1) * 0.03;
    }
    return buffer;
  }

  private setupWindLoop(ctx: AudioContext): void {
    if (!this.masterGain || !this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 310;
    filter.Q.value = 2.4;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.14;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start();
    lfo.start();

    this.windSource = src;
    this.windLfo = lfo;
    this.windGain = gain;
  }

  private setupVinylSystem(ctx: AudioContext): void {
    if (!this.masterGain) return;

    const vinylFilter = ctx.createBiquadFilter();
    vinylFilter.type = 'lowpass';
    vinylFilter.frequency.value = 920;
    vinylFilter.Q.value = 0.8;
    vinylFilter.connect(this.masterGain);
    this.vinylBus = vinylFilter;

    const crackleBuffer = this.createCrackleBuffer(ctx, 3.0);
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = crackleBuffer;
    crackleSrc.loop = true;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.value = 1850;
    crackleFilter.Q.value = 1.2;

    const crackleGain = ctx.createGain();
    crackleGain.gain.value = 0;

    crackleSrc.connect(crackleFilter);
    crackleFilter.connect(crackleGain);
    crackleGain.connect(this.masterGain);
    crackleSrc.start();

    this.vinylCrackleSource = crackleSrc;
    this.vinylCrackleGain = crackleGain;
  }

  private syncContinuousAmbience(): void {
    if (this.disposed) return;

    const activePlay = this.started && this.alive && !this.muted;

    // 1. Night / Dusk Wind
    if (this.ctx && this.windGain) {
      const now = this.ctx.currentTime;
      const targetWind =
        !activePlay
          ? 0
          : this.phase === 'NIGHT'
            ? 0.13
            : this.phase === 'DUSK'
              ? 0.065
              : 0;
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.35);
    }

    // 2. Classical Vinyl Loop (ONLY when generatorRunning && turntablePlaying)
    const shouldPlayVinyl = activePlay && this.generatorRunning && this.turntablePlaying;
    if (this.ctx && this.vinylCrackleGain) {
      this.vinylCrackleGain.gain.setTargetAtTime(
        shouldPlayVinyl ? 0.028 : 0,
        this.ctx.currentTime,
        0.15
      );
    }

    if (shouldPlayVinyl && this.vinylTimer === null) {
      this.playVinylNote();
      this.vinylTimer = setInterval(() => {
        this.playVinylNote();
      }, 480);
    } else if (!shouldPlayVinyl && this.vinylTimer !== null) {
      clearInterval(this.vinylTimer);
      this.vinylTimer = null;
    }

    // 3. Sanity < 30% Heartbeat
    this.syncHeartbeat();
  }

  private syncHeartbeat(): void {
    const shouldBeat =
      !this.disposed &&
      this.started &&
      this.alive &&
      !this.muted &&
      this.sanity < 30 &&
      this.ctx !== null &&
      this.ctx.state === 'running';

    if (shouldBeat && this.heartbeatTimeout === null) {
      this.scheduleNextHeartbeat();
    } else if (!shouldBeat && this.heartbeatTimeout !== null) {
      clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
  }

  private scheduleNextHeartbeat(): void {
    if (this.disposed) return;
    if (!this.started || !this.alive || this.muted || this.sanity >= 30) {
      this.heartbeatTimeout = null;
      return;
    }

    this.playHeartbeatDouble();
    const intervalMs = Math.max(460, Math.round(980 - (30 - Math.max(0, this.sanity)) * 16));
    this.heartbeatTimeout = setTimeout(() => {
      this.heartbeatTimeout = null;
      this.scheduleNextHeartbeat();
    }, intervalMs);
  }

  private canPlaySfx(): AudioContext | null {
    if (this.disposed || this.muted) return null;
    if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain) return null;
    return this.ctx;
  }

  private playVinylNote(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.vinylBus || !this.generatorRunning || !this.turntablePlaying) return;

    const chordIdx = Math.floor(this.vinylStep / 6) % VINYL_PROGRESSION.length;
    const noteIdx = this.vinylStep % 6;
    this.vinylStep++;

    const freq = VINYL_PROGRESSION[chordIdx][noteIdx];
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    // Subtle wow/flutter pitch drift of a 1970s turntable
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(freq * 0.997, now + 0.55);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.09, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.68);

    osc.connect(env);
    sub.connect(env);
    env.connect(this.vinylBus);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.72);
    sub.stop(now + 0.72);
  }

  private playHeartbeatDouble(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    this.triggerHeartThump(ctx, now, 70, 38, 0.24);
    this.triggerHeartThump(ctx, now + 0.19, 60, 32, 0.17);
  }

  private triggerHeartThump(
    ctx: AudioContext,
    startTime: number,
    fStart: number,
    fEnd: number,
    amp: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(fEnd, startTime + 0.13);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.15);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + 0.16);
  }

  private playRockThud(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.28, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(thudGain);
    thudGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  private playStakeHammer(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Heavy mallet impact
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.15);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);

    // Sharp wooden crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1150;
    hp.Q.value = 2.0;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.25, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    crack.connect(hp);
    hp.connect(cGain);
    cGain.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.08);
  }

  private playPistolCrack(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.18);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.22);

    const punch = ctx.createOscillator();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, now);
    punch.frequency.exponentialRampToValueAtTime(45, now + 0.08);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.32, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    punch.connect(pGain);
    pGain.connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.1);
  }

  private playIronBarClank(barred: boolean): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freqs = barred ? [380, 625, 990] : [460, 720, 1140];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.94, now + 0.22);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.23);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  private playSunBurnHiss(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.62);
  }

  private playCortmanSting(): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(190, now + 0.9);
    lp.connect(this.masterGain);

    // Eerie dissonant low minor-second sting
    const tones = [73.42, 77.78, 109.5];
    for (const freq of tones) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.92);

      osc.connect(gain);
      gain.connect(lp);
      osc.start(now);
      osc.stop(now + 0.95);
    }
  }

  private playPhaseChord(phase: DayPhase): void {
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const chords: Record<DayPhase, readonly number[]> = {
      DAWN: [220.0, 277.18, 329.63], // A major relief
      DAY: [196.0, 246.94, 293.66], // G major clear
      DUSK: [146.83, 174.61, 220.0, 261.63], // Dm7 sunset tension
      NIGHT: [110.0, 130.81, 155.56] // A diminished / dread
    };

    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = phase === 'NIGHT' ? 420 : 860;
    lp.connect(this.masterGain);

    for (const freq of chords[phase]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + 1.25);

      osc.connect(gain);
      gain.connect(lp);
      osc.start(now);
      osc.stop(now + 1.3);
    }
  }
}
