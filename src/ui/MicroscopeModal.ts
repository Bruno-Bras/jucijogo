import {
  MEDICAL_BOOKS_REQUIRED,
  MICROSCOPE_STAGES,
  MICROSCOPE_TOTAL_STAGES
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, MicroscopeStageConfig } from '../core/types';
import {
  analyzeMicroscopeSample,
  canUseMicroscope,
  evaluateMicroscopeAlignment
} from '../systems/ResearchSystem';

export interface MicroscopeAnalyzeResult {
  success: boolean;
  stage: number;
  bacillusDiscovered: boolean;
  message: string;
}

export interface MicroscopeModalOptions {
  onClickFeedback?: () => void;
  onSuccessFeedback?: () => void;
  /** Optional hook driven by rules' ResearchSystem (wired from main.ts or default fallback). */
  onAnalyze?: (state: GameState, focus: number, light: number) => MicroscopeAnalyzeResult;
  onClose?: () => void;
}

interface BloodCellParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface BacillusParticle {
  x: number;
  y: number;
  angle: number;
  angularVel: number;
  speed: number;
  length: number;
  phase: number;
  flagellaCount: number;
}

const CANVAS_SIZE = 220;

export class MicroscopeModal {
  private readonly bus: TypedEventBus;
  private readonly options: MicroscopeModalOptions;
  private readonly cleanups: Array<() => void> = [];
  private readonly unsubs: Array<() => void> = [];

  private readonly backdropEl: HTMLDivElement;
  private readonly canvasEl: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly stagePips: HTMLSpanElement[] = [];
  private readonly stageLabelEl: HTMLDivElement;
  private readonly warningEl: HTMLDivElement;
  private readonly focusRangeEl: HTMLInputElement;
  private readonly focusValEl: HTMLSpanElement;
  private readonly lightRangeEl: HTMLInputElement;
  private readonly lightValEl: HTMLSpanElement;
  private readonly clarityFillEl: HTMLDivElement;
  private readonly clarityValEl: HTMLSpanElement;
  private readonly resultEl: HTMLDivElement;
  private readonly analyzeBtnEl: HTMLButtonElement;
  private readonly closeBtnEl: HTMLButtonElement;

  private open = false;
  private latestState: GameState | null = null;
  private focus = 0.18;
  private light = 0.24;
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private simTime = 0;

  private readonly bloodCells: BloodCellParticle[] = [];
  private readonly bacilli: BacillusParticle[] = [];

  constructor(parent: HTMLElement, bus: TypedEventBus, options: MicroscopeModalOptions = {}) {
    this.bus = bus;
    this.options = options;

    this.initParticles();

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'hud-microscope-backdrop is-hidden';
    this.backdropEl.setAttribute('role', 'dialog');
    this.backdropEl.setAttribute('aria-modal', 'true');
    this.backdropEl.setAttribute('aria-label', 'Microscópio de 3 Estágios');

    const card = document.createElement('div');
    card.className = 'hud-microscope-card';

    const header = document.createElement('div');
    header.className = 'hud-modal-header';

    const title = document.createElement('span');
    title.className = 'hud-modal-title';
    title.textContent = 'MICROSCÓPIO · ANÁLISE HEMATOLÓGICA';

    this.closeBtnEl = document.createElement('button');
    this.closeBtnEl.type = 'button';
    this.closeBtnEl.className = 'hud-btn';
    this.closeBtnEl.textContent = '[Esc] Fechar';

    header.append(title, this.closeBtnEl);

    const body = document.createElement('div');
    body.className = 'hud-microscope-body';

    // Left: Circular optical lens + 3 stage pips
    const lensWrap = document.createElement('div');
    lensWrap.className = 'hud-microscope-lens-wrap';

    const bezel = document.createElement('div');
    bezel.className = 'hud-microscope-bezel';

    this.canvasEl = document.createElement('canvas');
    this.canvasEl.className = 'hud-microscope-canvas';
    this.canvasEl.width = CANVAS_SIZE;
    this.canvasEl.height = CANVAS_SIZE;
    this.ctx = this.canvasEl.getContext('2d');
    bezel.appendChild(this.canvasEl);

    const stagesBar = document.createElement('div');
    stagesBar.className = 'hud-microscope-stages';
    for (let i = 1; i <= MICROSCOPE_TOTAL_STAGES; i++) {
      const pip = document.createElement('span');
      pip.className = 'hud-stage-pip';
      pip.textContent = `Est. ${i}`;
      this.stagePips.push(pip);
      stagesBar.appendChild(pip);
    }

    lensWrap.append(bezel, stagesBar);

    // Right: Sliders, clarity meter, status, actions
    const controls = document.createElement('div');
    controls.className = 'hud-microscope-controls';

    this.stageLabelEl = document.createElement('div');
    this.stageLabelEl.className = 'hud-microscope-meta';
    this.stageLabelEl.textContent = MICROSCOPE_STAGES[0].label;

    this.warningEl = document.createElement('div');
    this.warningEl.className = 'hud-microscope-warning is-hidden';

    // Focus slider
    const focusGroup = document.createElement('div');
    focusGroup.className = 'hud-slider-group';
    const focusHeader = document.createElement('div');
    focusHeader.className = 'hud-slider-header';
    const focusLabel = document.createElement('label');
    focusLabel.htmlFor = 'microscope-focus-slider';
    focusLabel.textContent = 'Foco Micrométrico (←/→ ou A/D)';
    this.focusValEl = document.createElement('span');
    this.focusValEl.className = 'hud-slider-val';
    this.focusValEl.textContent = '18%';
    focusHeader.append(focusLabel, this.focusValEl);

    this.focusRangeEl = document.createElement('input');
    this.focusRangeEl.id = 'microscope-focus-slider';
    this.focusRangeEl.type = 'range';
    this.focusRangeEl.min = '0';
    this.focusRangeEl.max = '100';
    this.focusRangeEl.step = '1';
    this.focusRangeEl.value = String(Math.round(this.focus * 100));
    this.focusRangeEl.className = 'hud-range';
    focusGroup.append(focusHeader, this.focusRangeEl);

    // Light / Diaphragm slider
    const lightGroup = document.createElement('div');
    lightGroup.className = 'hud-slider-group';
    const lightHeader = document.createElement('div');
    lightHeader.className = 'hud-slider-header';
    const lightLabel = document.createElement('label');
    lightLabel.htmlFor = 'microscope-light-slider';
    lightLabel.textContent = 'Luz / Diafragma (↑/↓ ou W/S)';
    this.lightValEl = document.createElement('span');
    this.lightValEl.className = 'hud-slider-val';
    this.lightValEl.textContent = '24%';
    lightHeader.append(lightLabel, this.lightValEl);

    this.lightRangeEl = document.createElement('input');
    this.lightRangeEl.id = 'microscope-light-slider';
    this.lightRangeEl.type = 'range';
    this.lightRangeEl.min = '0';
    this.lightRangeEl.max = '100';
    this.lightRangeEl.step = '1';
    this.lightRangeEl.value = String(Math.round(this.light * 100));
    this.lightRangeEl.className = 'hud-range';
    lightGroup.append(lightHeader, this.lightRangeEl);

    // Clarity meter
    const clarityWrap = document.createElement('div');
    clarityWrap.className = 'hud-clarity-meter';
    const clarityHeader = document.createElement('div');
    clarityHeader.className = 'hud-slider-header';
    const clarityTitle = document.createElement('span');
    clarityTitle.textContent = 'Nitidez Óptica';
    this.clarityValEl = document.createElement('span');
    this.clarityValEl.className = 'hud-slider-val';
    this.clarityValEl.textContent = '0%';
    clarityHeader.append(clarityTitle, this.clarityValEl);

    const clarityTrack = document.createElement('div');
    clarityTrack.className = 'hud-clarity-track';
    this.clarityFillEl = document.createElement('div');
    this.clarityFillEl.className = 'hud-clarity-fill';
    clarityTrack.appendChild(this.clarityFillEl);
    clarityWrap.append(clarityHeader, clarityTrack);

    this.resultEl = document.createElement('div');
    this.resultEl.className = 'hud-microscope-result is-hidden';

    const actions = document.createElement('div');
    actions.className = 'hud-microscope-actions';
    const hint = document.createElement('span');
    hint.className = 'hud-microscope-hint';
    hint.textContent = '[Enter / Espaço] Registrar lâmina';

    this.analyzeBtnEl = document.createElement('button');
    this.analyzeBtnEl.type = 'button';
    this.analyzeBtnEl.className = 'hud-btn hud-btn-primary';
    this.analyzeBtnEl.textContent = 'Analisar Lâmina';

    actions.append(hint, this.analyzeBtnEl);

    controls.append(
      this.stageLabelEl,
      this.warningEl,
      focusGroup,
      lightGroup,
      clarityWrap,
      this.resultEl,
      actions
    );

    body.append(lensWrap, controls);
    card.append(header, body);
    this.backdropEl.appendChild(card);
    parent.appendChild(this.backdropEl);

    this.bindEvents();
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean, state?: GameState | null): void {
    if (state !== undefined) {
      this.latestState = state;
    }
    if (this.open === open) {
      if (open) this.refreshUI();
      return;
    }

    this.open = open;
    this.backdropEl.classList.toggle('is-hidden', !open);

    if (open) {
      this.refreshUI();
      this.startLoop();
    } else {
      this.stopLoop();
      this.options.onClose?.();
    }
  }

  update(state: GameState): void {
    this.latestState = state;
    if (this.open) {
      this.refreshUI();
    }
  }

  dispose(): void {
    this.stopLoop();
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups.length = 0;
    this.backdropEl.remove();
  }

  private addListener<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    type: K,
    listener: (ev: GlobalEventHandlersEventMap[K]) => void
  ): void {
    const wrapped = listener as EventListener;
    target.addEventListener(type, wrapped);
    this.cleanups.push(() => target.removeEventListener(type, wrapped));
  }

  private bindEvents(): void {
    this.addListener(this.closeBtnEl, 'click', () => {
      this.setOpen(false);
    });

    this.addListener(this.backdropEl, 'click', (ev: MouseEvent) => {
      if (ev.target === this.backdropEl) {
        this.setOpen(false);
      }
    });

    this.addListener(this.focusRangeEl, 'input', () => {
      this.focus = clamp01(Number(this.focusRangeEl.value) / 100);
      this.options.onClickFeedback?.();
      this.refreshSliders();
    });

    this.addListener(this.lightRangeEl, 'input', () => {
      this.light = clamp01(Number(this.lightRangeEl.value) / 100);
      this.options.onClickFeedback?.();
      this.refreshSliders();
    });

    this.addListener(this.analyzeBtnEl, 'click', () => {
      this.submitAnalysis();
    });

    this.addListener(window, 'keydown', (ev: KeyboardEvent) => {
      if (!this.open) return;
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;

      const key = ev.key.toLowerCase();
      if (key === 'escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.setOpen(false);
        return;
      }

      if (key === 'arrowleft' || key === 'a') {
        ev.preventDefault();
        ev.stopPropagation();
        this.nudgeFocus(-0.02);
        return;
      }
      if (key === 'arrowright' || key === 'd') {
        ev.preventDefault();
        ev.stopPropagation();
        this.nudgeFocus(0.02);
        return;
      }
      if (key === 'arrowup' || key === 'w') {
        ev.preventDefault();
        ev.stopPropagation();
        this.nudgeLight(0.02);
        return;
      }
      if (key === 'arrowdown' || key === 's') {
        ev.preventDefault();
        ev.stopPropagation();
        this.nudgeLight(-0.02);
        return;
      }
      if (key === 'enter' || key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        this.submitAnalysis();
      }
    });

    this.unsubs.push(
      this.bus.on('research:analysisResult', (payload) => {
        this.showResult(payload.message, payload.success);
        if (payload.success) {
          this.options.onSuccessFeedback?.();
        }
        if (this.open) {
          this.refreshUI();
        }
      })
    );
  }

  private nudgeFocus(delta: number): void {
    this.focus = clamp01(Math.round((this.focus + delta) * 100) / 100);
    this.focusRangeEl.value = String(Math.round(this.focus * 100));
    this.options.onClickFeedback?.();
    this.refreshSliders();
  }

  private nudgeLight(delta: number): void {
    this.light = clamp01(Math.round((this.light + delta) * 100) / 100);
    this.lightRangeEl.value = String(Math.round(this.light * 100));
    this.options.onClickFeedback?.();
    this.refreshSliders();
  }

  private getActiveStageConfig(): MicroscopeStageConfig {
    const completed = this.latestState?.phase2Hooks.research.analyzedStages ?? 0;
    const idx = Math.max(0, Math.min(MICROSCOPE_STAGES.length - 1, completed));
    return MICROSCOPE_STAGES[idx];
  }

  private getBlockerMessage(state: GameState): string | null {
    const check = canUseMicroscope(state);
    if (check.ok || check.code === 'ALREADY_COMPLETE') {
      return null;
    }
    return check.reason ?? 'Não é possível usar o microscópio agora.';
  }

  private computeOpticalMetrics(stage: MicroscopeStageConfig): {
    focusAccuracy: number;
    lightAccuracy: number;
    clarity: number;
    inWindow: boolean;
  } {
    const evalRes = evaluateMicroscopeAlignment(stage, this.focus, this.light);
    const focusCenter = (stage.focusMin + stage.focusMax) * 0.5;
    const focusHalf = Math.max(0.04, (stage.focusMax - stage.focusMin) * 0.5);
    const lightCenter = (stage.lightMin + stage.lightMax) * 0.5;
    const lightHalf = Math.max(0.04, (stage.lightMax - stage.lightMin) * 0.5);

    const focusAccuracy = clamp01(
      1 - Math.max(0, Math.abs(this.focus - focusCenter) - focusHalf * 0.35) / 0.42
    );
    const lightAccuracy = clamp01(
      1 - Math.max(0, Math.abs(this.light - lightCenter) - lightHalf * 0.35) / 0.42
    );

    return {
      focusAccuracy,
      lightAccuracy,
      clarity: evalRes.clarity,
      inWindow: evalRes.aligned
    };
  }

  private refreshUI(): void {
    const state = this.latestState;
    const completed = state?.phase2Hooks.research.analyzedStages ?? 0;
    const discovered = state?.phase2Hooks.research.bacillusDiscovered ?? false;
    const stage = this.getActiveStageConfig();

    this.stagePips.forEach((pip, idx) => {
      pip.classList.remove('is-active', 'is-done');
      if (idx < completed || discovered) {
        pip.classList.add('is-done');
      } else if (idx === completed) {
        pip.classList.add('is-active');
      }
    });

    if (discovered) {
      this.stageLabelEl.textContent =
        'Pesquisa Concluída — Bacilo vampiris isolado. A praga tem causa biológica, não sobrenatural.';
      this.showResult(MICROSCOPE_STAGES[MICROSCOPE_STAGES.length - 1].finding, true);
    } else {
      const sampleLabel =
        stage.sampleType === 'living' ? 'Lâmina: Vivo Infectado' : 'Lâmina: Morto-Vivo';
      const books = state?.phase2Hooks.research.medicalBooks ?? 0;
      const samplesL = state?.phase2Hooks.research.bloodSamples.living ?? 0;
      const samplesU = state?.phase2Hooks.research.bloodSamples.undead ?? 0;
      this.stageLabelEl.textContent = `${stage.label} · ${sampleLabel} (Livros ${books}/${MEDICAL_BOOKS_REQUIRED} · Amostras V:${samplesL} / MV:${samplesU})`;
    }

    const blocker = state ? this.getBlockerMessage(state) : null;
    if (blocker) {
      this.warningEl.textContent = blocker;
      this.warningEl.classList.remove('is-hidden');
    } else {
      this.warningEl.classList.add('is-hidden');
    }

    this.analyzeBtnEl.disabled = Boolean(blocker) || discovered;
    this.analyzeBtnEl.textContent = discovered
      ? 'Bacilo Identificado'
      : `Registrar Estágio ${stage.stage}/3`;

    this.refreshSliders();
  }

  private refreshSliders(): void {
    this.focusValEl.textContent = `${Math.round(this.focus * 100)}%`;
    this.lightValEl.textContent = `${Math.round(this.light * 100)}%`;

    const stage = this.getActiveStageConfig();
    const { clarity } = this.computeOpticalMetrics(stage);
    const pct = Math.round(clarity * 100);
    this.clarityValEl.textContent = `${pct}%`;
    this.clarityFillEl.style.width = `${pct}%`;
  }

  private showResult(text: string, isPositive: boolean): void {
    this.resultEl.textContent = text;
    this.resultEl.classList.remove('is-hidden');
    this.resultEl.style.borderColor = isPositive
      ? 'rgba(127, 166, 90, 0.58)'
      : 'rgba(212, 140, 50, 0.5)';
    this.resultEl.style.background = isPositive
      ? 'rgba(34, 44, 24, 0.45)'
      : 'rgba(54, 34, 16, 0.42)';
  }

  private submitAnalysis(): void {
    const state = this.latestState;
    if (!state) return;

    const blocker = this.getBlockerMessage(state);
    if (blocker) {
      this.showResult(blocker, false);
      return;
    }

    const res = this.options.onAnalyze
      ? this.options.onAnalyze(state, this.focus, this.light)
      : analyzeMicroscopeSample(state, this.focus, this.light, this.bus);

    this.showResult(res.message, res.success);
    if (res.success) {
      this.options.onSuccessFeedback?.();
    }
    this.refreshUI();
  }

  private initParticles(): void {
    // Deterministic seeded-like spread of erythrocytes + bacillus vampiris rods
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const dist = 22 + ((i * 37) % 68);
      this.bloodCells.push({
        x: CANVAS_SIZE * 0.5 + Math.cos(angle) * dist,
        y: CANVAS_SIZE * 0.5 + Math.sin(angle) * dist,
        vx: Math.cos(angle + 1.3) * (3 + (i % 4)),
        vy: Math.sin(angle + 1.3) * (3 + ((i + 2) % 4)),
        radius: 6 + (i % 4) * 1.4,
        alpha: 0.25 + (i % 3) * 0.1,
        phase: i * 0.7
      });
    }

    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + 0.4;
      const dist = 14 + ((i * 29) % 58);
      this.bacilli.push({
        x: CANVAS_SIZE * 0.5 + Math.cos(angle) * dist,
        y: CANVAS_SIZE * 0.5 + Math.sin(angle) * dist,
        angle: angle + 0.9,
        angularVel: (i % 2 === 0 ? 1 : -1) * (0.25 + (i % 3) * 0.12),
        speed: 11 + (i % 4) * 4.5,
        length: 13 + (i % 3) * 3,
        phase: i * 1.15,
        flagellaCount: i % 2 === 0 ? 2 : 3
      });
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (now: number): void => {
      if (!this.open) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.simTime += dt;
      this.stepParticles(dt);
      this.renderLens();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private stepParticles(dt: number): void {
    const cx = CANVAS_SIZE * 0.5;
    const cy = CANVAS_SIZE * 0.5;
    const maxR = CANVAS_SIZE * 0.44;

    for (const cell of this.bloodCells) {
      cell.x += cell.vx * dt;
      cell.y += cell.vy * dt;
      const dx = cell.x - cx;
      const dy = cell.y - cy;
      if (dx * dx + dy * dy > maxR * maxR) {
        cell.vx *= -1;
        cell.vy *= -1;
      }
    }

    for (const rod of this.bacilli) {
      rod.angle += (rod.angularVel + Math.sin(this.simTime * 2.1 + rod.phase) * 0.45) * dt;
      rod.x += Math.cos(rod.angle) * rod.speed * dt;
      rod.y += Math.sin(rod.angle) * rod.speed * dt;

      const dx = rod.x - cx;
      const dy = rod.y - cy;
      if (dx * dx + dy * dy > (maxR - 8) * (maxR - 8)) {
        rod.angle = Math.atan2(-dy, -dx) + (Math.sin(this.simTime + rod.phase) * 0.35);
      }
    }
  }

  private renderLens(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const stage = this.getActiveStageConfig();
    const { focusAccuracy, lightAccuracy, clarity } = this.computeOpticalMetrics(stage);
    const dustContaminated =
      this.latestState?.time.weather === 'DUST_STORM' &&
      !this.latestState?.house.dustShelterBuilt;

    const w = CANVAS_SIZE;
    const h = CANVAS_SIZE;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Circular optical mask
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Illumination field (too low = dark murky, sweet spot = warm 1970s histological amber-olive, too high = glare)
    const lum = Math.round(14 + this.light * 198);
    const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, cx);
    const rCenter = Math.min(255, Math.round(lum * 0.96 + 18));
    const gCenter = Math.min(255, Math.round(lum * 0.92 + 16));
    const bCenter = Math.min(255, Math.round(lum * 0.68 + 8));
    bgGrad.addColorStop(0, `rgb(${rCenter}, ${gCenter}, ${bCenter})`);
    bgGrad.addColorStop(
      0.78,
      `rgb(${Math.round(rCenter * 0.62)}, ${Math.round(gCenter * 0.62)}, ${Math.round(bCenter * 0.48)})`
    );
    bgGrad.addColorStop(1, 'rgb(10, 11, 8)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Optical focus blur (crisp when focusAccuracy -> 1)
    const blurPx = (1 - focusAccuracy) * 5.2 + (dustContaminated ? 2.4 : 0);
    ctx.filter = blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : 'none';

    // 1. Red blood cells (erythrocytes)
    for (const cell of this.bloodCells) {
      const wobble = Math.sin(this.simTime * 1.4 + cell.phase) * 0.6;
      const r = cell.radius + wobble;
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, r, 0, Math.PI * 2);
      ctx.fillStyle =
        stage.sampleType === 'living'
          ? `rgba(148, 42, 36, ${cell.alpha * (0.4 + lightAccuracy * 0.55)})`
          : `rgba(108, 34, 32, ${cell.alpha * (0.35 + lightAccuracy * 0.5)})`;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgba(74, 18, 18, ${0.35 + focusAccuracy * 0.35})`;
      ctx.stroke();

      // Inner biconcave dimple
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(218, 178, 130, ${0.12 + lightAccuracy * 0.16})`;
      ctx.fill();
    }

    // 2. Bacillus vampiris rods with moving sinusoidal flagella
    const visibleBacilli = stage.stage === 1 ? 4 : stage.stage === 2 ? 7 : this.bacilli.length;
    const rodAlpha = clamp01(0.24 + clarity * 0.74);

    for (let i = 0; i < visibleBacilli; i++) {
      const rod = this.bacilli[i];
      ctx.save();
      ctx.translate(rod.x, rod.y);
      ctx.rotate(rod.angle);

      // Moving sinusoidal flagella trailing behind the bacillus
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(38, 62, 34, ${rodAlpha * 0.85})`;
      for (let f = 0; f < rod.flagellaCount; f++) {
        const yOffset = (f - (rod.flagellaCount - 1) * 0.5) * 2.2;
        ctx.beginPath();
        ctx.moveTo(-rod.length * 0.5, yOffset);
        const tailLen = 14 + stage.stage * 3;
        for (let seg = 1; seg <= 7; seg++) {
          const t = seg / 7;
          const sx = -rod.length * 0.5 - t * tailLen;
          const wave =
            Math.sin(this.simTime * 11.5 - t * 6.5 + rod.phase + f * 1.4) * (2.2 + t * 2.8);
          ctx.lineTo(sx, yOffset + wave);
        }
        ctx.stroke();
      }

      // Rod capsule body (anaerobic bacillus)
      const halfL = rod.length * 0.5;
      const bodyW = 2.6 + stage.stage * 0.35;
      ctx.beginPath();
      ctx.roundRect(-halfL, -bodyW * 0.5, rod.length, bodyW, bodyW * 0.5);
      ctx.fillStyle = `rgba(52, 82, 42, ${rodAlpha})`;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(18, 34, 16, ${rodAlpha})`;
      ctx.stroke();

      // Internal spore highlight when focused
      if (clarity > 0.6) {
        ctx.beginPath();
        ctx.arc(halfL * 0.35, 0, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(218, 236, 178, ${(clarity - 0.5) * 1.4})`;
        ctx.fill();
      }

      ctx.restore();
    }

    ctx.filter = 'none';

    // Dust storm grit overlay if unshielded
    if (dustContaminated) {
      ctx.fillStyle = 'rgba(176, 128, 66, 0.34)';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 36; i++) {
        const dx = ((i * 53 + this.simTime * 42) % w);
        const dy = ((i * 31 + Math.sin(this.simTime + i) * 14) % h);
        ctx.fillStyle = 'rgba(72, 52, 26, 0.65)';
        ctx.fillRect(dx, dy, 2, 2);
      }
    }

    // Over-exposure glare when light is cranked way too high
    if (this.light > 0.85) {
      const glare = (this.light - 0.85) / 0.15;
      ctx.fillStyle = `rgba(255, 248, 224, ${(glare * 0.68).toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Engraved 1970s ocular reticle crosshairs & scale ticks
    ctx.strokeStyle = 'rgba(20, 18, 14, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx + 26, cy);
    ctx.moveTo(cx, cy - 26);
    ctx.lineTo(cx, cy + 26);
    ctx.stroke();

    for (let t = -20; t <= 20; t += 5) {
      if (t === 0) continue;
      ctx.beginPath();
      ctx.moveTo(cx + t, cy - 2.5);
      ctx.lineTo(cx + t, cy + 2.5);
      ctx.stroke();
    }

    // Subtle lens rim vignette
    const vig = ctx.createRadialGradient(cx, cy, cx * 0.72, cx, cy, cx);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
