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

// Somber ending elegy progression (slow D minor / Bb / Gm / A)
const ENDING_ELEGY: ReadonlyArray<readonly number[]> = [
  [146.83, 220.0, 261.63, 349.23], // Dm7
  [116.54, 174.61, 233.08, 293.66], // Bbmaj7
  [98.0, 146.83, 233.08, 261.63], // Gm7
  [110.0, 164.81, 207.65, 293.66] // A(b9)/A
];

export class ProceduralAudio {
  private readonly bus: TypedEventBus;
  private readonly unsubs: Array<() => void> = [];
  private readonly gestureCleanups: Array<() => void> = [];
  private readonly sfxThrottleMs = new Map<string, number>();

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;

  private jeepGain: GainNode | null = null;
  private jeepOsc: OscillatorNode | null = null;
  private jeepSubOsc: OscillatorNode | null = null;
  private jeepLfo: OscillatorNode | null = null;

  private vinylBus: BiquadFilterNode | null = null;
  private vinylCrackleGain: GainNode | null = null;
  private vinylCrackleSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private vinylTimer: ReturnType<typeof setInterval> | null = null;
  private vinylStep = 0;
  private heartbeatTimeout: ReturnType<typeof setTimeout> | null = null;
  private endingTimer: ReturnType<typeof setInterval> | null = null;
  private endingStep = 0;
  private jeepBurstTimeout: ReturnType<typeof setTimeout> | null = null;

  private muted = false;
  private disposed = false;

  // Tracked state for continuous ambience
  private started = false;
  private alive = true;
  private endingReached = false;
  private phase: DayPhase = 'DAWN';
  private generatorRunning = true;
  private turntablePlaying = false;
  private sanity = 82;
  private jeepLoopActive = false;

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

  setJeepEngineActive(active: boolean): void {
    this.jeepLoopActive = active;
    this.syncContinuousAmbience();
  }

  playMicroscopeClick(): void {
    if (!this.canTriggerThrottled('microscope_click', 55)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.018);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  playMicroscopeSuccess(): void {
    if (!this.canTriggerThrottled('microscope_success', 350)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const notes = [329.63, 440.0, 523.25];
    notes.forEach((freq, i) => {
      if (!this.masterGain) return;
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + 0.34);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playDogBark(): void {
    if (!this.canTriggerThrottled('dog_sound', 450)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      if (!this.masterGain) return;
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const base = idx === 0 ? 340 : 390;
      osc.frequency.setValueAtTime(base * 0.72, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.15, t + 0.03);
      osc.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.11);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(680, t);
      bp.Q.value = 2.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  playDogWhine(): void {
    if (!this.canTriggerThrottled('dog_sound', 550)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.linearRampToValueAtTime(640, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.52);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.54);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.56);
  }

  update(state: GameState): void {
    if (this.disposed) return;
    this.started = state.started;
    this.alive = state.survival.alive;
    this.endingReached = state.phase2Hooks.ending.reached;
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

    this.stopLoopsAndTimers();

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private stopLoopsAndTimers(): void {
    if (this.vinylTimer !== null) {
      clearInterval(this.vinylTimer);
      this.vinylTimer = null;
    }
    if (this.heartbeatTimeout !== null) {
      clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
    if (this.endingTimer !== null) {
      clearInterval(this.endingTimer);
      this.endingTimer = null;
    }
    if (this.jeepBurstTimeout !== null) {
      clearTimeout(this.jeepBurstTimeout);
      this.jeepBurstTimeout = null;
    }

    const stoppable: Array<{ stop(): void } | null> = [
      this.windSource,
      this.windLfo,
      this.vinylCrackleSource,
      this.jeepOsc,
      this.jeepSubOsc,
      this.jeepLfo
    ];
    for (const node of stoppable) {
      try {
        node?.stop();
      } catch {
        // Ignore already stopped nodes
      }
    }
  }

  private canTriggerThrottled(key: string, minIntervalMs: number): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.sfxThrottleMs.get(key) ?? -Infinity;
    if (now - prev < minIntervalMs) {
      return false;
    }
    this.sfxThrottleMs.set(key, now);
    return true;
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
      this.setupJeepEngineLoop(ctx);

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
        this.endingReached = false;
        this.stopEndingMusic();
        this.ensureContext();
        this.syncContinuousAmbience();
      }),
      this.bus.on('ui:restartRequested', () => {
        this.started = true;
        this.alive = true;
        this.endingReached = false;
        this.sanity = 82;
        this.phase = 'DAWN';
        this.turntablePlaying = false;
        this.jeepLoopActive = false;
        this.stopEndingMusic();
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
        this.jeepLoopActive = false;
        this.syncContinuousAmbience();
      }),
      this.bus.on('vampire:rockThrown', () => {
        this.playRoofRockThud();
      }),
      this.bus.on('house:windowDamaged', (payload) => {
        if (payload.source === 'claw') {
          this.playWoodClawScrape();
        } else {
          this.playRoofRockThud();
        }
      }),
      this.bus.on('house:windowBreached', () => {
        this.playWindowCrash();
      }),
      this.bus.on('house:backDoorDamaged', () => {
        this.playWoodClawScrape();
      }),
      this.bus.on('combat:pistolFired', (payload) => {
        this.playPistolCrackWithTail();
        if (!payload.hit) {
          this.playRicochet();
        }
      }),
      this.bus.on('combat:hit', (payload) => {
        if (payload.damageType === 'BULLET') {
          if (payload.immune) {
            this.playImmuneThud();
          } else {
            this.playBulletFleshHit();
          }
        } else if (payload.damageType === 'STAKE') {
          this.playStakeHammer();
        } else if (payload.damageType === 'MELEE') {
          this.playBulletFleshHit();
        }
      }),
      this.bus.on('combat:stakeSwing', (payload) => {
        this.playStakeWhoosh();
        if (payload.hit) {
          this.playStakeHammer();
        }
      }),
      this.bus.on('combat:stakeDriven', () => {
        this.playStakeHammer();
      }),
      this.bus.on('combat:playerHurt', () => {
        this.playPlayerHurt();
      }),
      this.bus.on('house:doorToggled', (payload) => {
        this.playIronBarClank(payload.barred);
      }),
      this.bus.on('vampire:sunBurn', () => {
        this.playSunBurnHiss();
      }),
      this.bus.on('vampire:taunt', () => {
        this.playCortmanSting();
      }),
      this.bus.on('travel:departed', () => {
        this.triggerJeepTransitBurst();
      }),
      this.bus.on('travel:arrived', () => {
        if (this.jeepBurstTimeout !== null) {
          clearTimeout(this.jeepBurstTimeout);
          this.jeepBurstTimeout = null;
        }
        this.jeepLoopActive = false;
        this.syncContinuousAmbience();
      }),
      this.bus.on('dog:stateChanged', (payload) => {
        if (payload.state === 'SICK' || payload.state === 'GONE') {
          this.playDogWhine();
        } else if (payload.state === 'WARY' || payload.state === 'TRUSTING') {
          this.playDogBark();
        }
      }),
      this.bus.on('research:analysisResult', (payload) => {
        if (payload.success) {
          this.playMicroscopeSuccess();
        } else {
          this.playMicroscopeClick();
        }
      }),
      this.bus.on('campaign:ending', () => {
        this.endingReached = true;
        this.jeepLoopActive = false;
        this.syncContinuousAmbience();
        this.startEndingMusic();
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
      data[i] =
        Math.random() < 0.0022
          ? (Math.random() * 2 - 1) * 0.75
          : (Math.random() * 2 - 1) * 0.03;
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

  private setupJeepEngineLoop(ctx: AudioContext): void {
    if (!this.masterGain) return;

    // 1970s Willy military jeep low flathead-4 rumble
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 46;

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 23;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 11.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 6.5;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 185;
    lp.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    osc.connect(lp);
    subOsc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);

    osc.start();
    subOsc.start();
    lfo.start();

    this.jeepOsc = osc;
    this.jeepSubOsc = subOsc;
    this.jeepLfo = lfo;
    this.jeepGain = gain;
  }

  private triggerJeepTransitBurst(): void {
    if (this.jeepBurstTimeout !== null) {
      clearTimeout(this.jeepBurstTimeout);
      this.jeepBurstTimeout = null;
    }
    this.jeepLoopActive = true;
    this.syncContinuousAmbience();
    this.jeepBurstTimeout = setTimeout(() => {
      this.jeepBurstTimeout = null;
      this.jeepLoopActive = false;
      this.syncContinuousAmbience();
    }, 1500);
  }

  private syncContinuousAmbience(): void {
    if (this.disposed) return;

    const activePlay = this.started && this.alive && !this.endingReached && !this.muted;

    // 1. Night / Dusk Wind
    if (this.ctx && this.windGain) {
      const now = this.ctx.currentTime;
      const targetWind = !activePlay
        ? 0
        : this.phase === 'NIGHT'
          ? 0.13
          : this.phase === 'DUSK'
            ? 0.065
            : 0;
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.35);
    }

    // 2. Jeep Engine Loop
    if (this.ctx && this.jeepGain) {
      const targetJeep = activePlay && this.jeepLoopActive ? 0.14 : 0;
      this.jeepGain.gain.setTargetAtTime(targetJeep, this.ctx.currentTime, 0.12);
    }

    // 3. Classical Vinyl Loop (ONLY when generatorRunning && turntablePlaying)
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

    // 4. Sanity < 25% Heartbeat (AGENTS M4.3)
    this.syncHeartbeat();
  }

  private syncHeartbeat(): void {
    const shouldBeat =
      !this.disposed &&
      this.started &&
      this.alive &&
      !this.endingReached &&
      !this.muted &&
      this.sanity < 25 &&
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
    if (!this.started || !this.alive || this.endingReached || this.muted || this.sanity >= 25) {
      this.heartbeatTimeout = null;
      return;
    }

    this.playHeartbeatDouble();
    const intervalMs = Math.max(440, Math.round(920 - (25 - Math.max(0, this.sanity)) * 18));
    this.heartbeatTimeout = setTimeout(() => {
      this.heartbeatTimeout = null;
      this.scheduleNextHeartbeat();
    }, intervalMs);
  }

  private startEndingMusic(): void {
    if (this.disposed || this.endingTimer !== null) return;
    this.endingStep = 0;
    this.playEndingChord();
    this.endingTimer = setInterval(() => {
      if (this.disposed || !this.endingReached) {
        this.stopEndingMusic();
        return;
      }
      this.playEndingChord();
    }, 2400);
  }

  private stopEndingMusic(): void {
    if (this.endingTimer !== null) {
      clearInterval(this.endingTimer);
      this.endingTimer = null;
    }
  }

  private playEndingChord(): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.masterGain) return;

    const chord = ENDING_ELEGY[this.endingStep % ENDING_ELEGY.length];
    this.endingStep++;

    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 640;
    lp.connect(this.masterGain);

    chord.forEach((freq, idx) => {
      const start = now + idx * 0.14;
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.11 : 0.065, start + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 2.35);

      osc.connect(gain);
      gain.connect(lp);
      osc.start(start);
      osc.stop(start + 2.4);
    });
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
    this.triggerHeartThump(ctx, now, 70, 38, 0.25);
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

  private playRoofRockThud(): void {
    if (!this.canTriggerThrottled('rock_thud', 160)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Hollow wooden roof / board impact
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.28, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(thudGain);
    thudGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);

    // Roof shingle scatter rattle
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.16);
    bp.Q.value = 1.5;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.18);
  }

  private playStakeWhoosh(): void {
    if (!this.canTriggerThrottled('stake_whoosh', 140)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(1180, now + 0.08);
    bp.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.14);
  }

  private playStakeHammer(): void {
    if (!this.canTriggerThrottled('stake_hammer', 140)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Heavy mallet thunk
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.15);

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
    hp.frequency.value = 1220;
    hp.Q.value = 2.0;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.26, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    crack.connect(hp);
    hp.connect(cGain);
    cGain.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.085);
  }

  private playPistolCrackWithTail(): void {
    if (!this.canTriggerThrottled('pistol_crack', 90)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    // Initial dry .38 revolver report
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.46, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.26);

    // Street echo tail (Cimarron alley slapback)
    const tail = ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const tailLp = ctx.createBiquadFilter();
    tailLp.type = 'lowpass';
    tailLp.frequency.setValueAtTime(620, now + 0.06);
    tailLp.frequency.exponentialRampToValueAtTime(190, now + 0.56);

    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.0001, now);
    tailGain.gain.setValueAtTime(0.14, now + 0.07);
    tailGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.58);

    tail.connect(tailLp);
    tailLp.connect(tailGain);
    tailGain.connect(this.masterGain);
    tail.start(now + 0.06);
    tail.stop(now + 0.6);

    // Low barrel punch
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

  private playBulletFleshHit(): void {
    if (!this.canTriggerThrottled('bullet_flesh', 80)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(155, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.09);

    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.28, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    thump.connect(tGain);
    tGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.11);

    const wet = ctx.createBufferSource();
    wet.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.Q.value = 1.9;
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.2, now);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    wet.connect(bp);
    bp.connect(wGain);
    wGain.connect(this.masterGain);
    wet.start(now);
    wet.stop(now + 0.085);
  }

  private playImmuneThud(): void {
    if (!this.canTriggerThrottled('immune_thud', 100)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    // Deadened heavy thud + muted metallic graze on immune undead
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(110, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.12);

    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.26, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    thud.connect(tGain);
    tGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.14);

    const ping = ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(980, now + 0.01);
    ping.frequency.exponentialRampToValueAtTime(620, now + 0.09);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.09, now + 0.01);
    pGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.1);

    ping.connect(pGain);
    pGain.connect(this.masterGain);
    ping.start(now + 0.01);
    ping.stop(now + 0.11);
  }

  private playRicochet(): void {
    if (!this.canTriggerThrottled('ricochet', 110)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + 0.03;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2150, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.13);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playPlayerHurt(): void {
    if (!this.canTriggerThrottled('player_hurt', 260)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Vocal grunt (low formant drop)
    const grunt = ctx.createOscillator();
    grunt.type = 'sawtooth';
    grunt.frequency.setValueAtTime(165, now);
    grunt.frequency.exponentialRampToValueAtTime(92, now + 0.16);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(420, now);
    formant.Q.value = 2.6;

    const gGain = ctx.createGain();
    gGain.gain.setValueAtTime(0.001, now);
    gGain.gain.linearRampToValueAtTime(0.24, now + 0.02);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    grunt.connect(formant);
    formant.connect(gGain);
    gGain.connect(this.masterGain);
    grunt.start(now);
    grunt.stop(now + 0.19);

    // Body impact thud
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98, now);
    thud.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.32, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    thud.connect(tGain);
    tGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.16);
  }

  private playIronBarClank(barred: boolean): void {
    if (!this.canTriggerThrottled('door_clank', 150)) return;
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
    if (!this.canTriggerThrottled('sun_burn', 700)) return;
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

  private playWoodClawScrape(): void {
    if (!this.canTriggerThrottled('claw_scrape', 400)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.linearRampToValueAtTime(1250, now + 0.14);
    bp.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.24);
  }

  private playWindowCrash(): void {
    if (!this.canTriggerThrottled('window_crash', 300)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.45);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    noise.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.5);
  }

  private playCortmanSting(): void {
    if (!this.canTriggerThrottled('cortman_sting', 1500)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(190, now + 0.9);
    lp.connect(this.masterGain);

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
    if (!this.canTriggerThrottled('phase_chord', 800)) return;
    const ctx = this.canPlaySfx();
    if (!ctx || !this.masterGain) return;

    const chords: Record<DayPhase, readonly number[]> = {
      DAWN: [220.0, 277.18, 329.63],
      DAY: [196.0, 246.94, 293.66],
      DUSK: [146.83, 174.61, 220.0, 261.63],
      NIGHT: [110.0, 130.81, 155.56]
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
