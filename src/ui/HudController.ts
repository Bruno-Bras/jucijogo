import {
  DAWN_MINUTE,
  formatClock,
  MINUTES_PER_DAY,
  NIGHT_MINUTE
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  CraftingRecipeId,
  DayPhase,
  EquippedTool,
  GameState,
  InteractablePrompt,
  ItemId,
  NarrativeEntry,
  NarrativeSeverity,
  WeatherType
} from '../core/types';
import './hud.css';

export interface HudAudioBridge {
  toggleMute(): boolean;
  isMuted(): boolean;
}

export interface HudControllerOptions {
  root?: HTMLElement | null;
  onToggleMute?: () => boolean;
  audio?: HudAudioBridge;
}

interface RecipeMeta {
  id: CraftingRecipeId;
  title: string;
  costLabel: string;
  canCraft: (state: GameState) => boolean;
  alreadyDone?: (state: GameState) => boolean;
}

const MAX_NARRATIVE_ITEMS = 6;

const INVENTORY_LABELS: ReadonlyArray<{ id: ItemId; label: string }> = [
  { id: 'wood_plank', label: 'Tábuas de Madeira' },
  { id: 'stake', label: 'Estacas' },
  { id: 'pistol_ammo', label: 'Munição .38' },
  { id: 'garlic_bulb', label: 'Bulbos de Alho' },
  { id: 'garlic_necklace', label: 'Colares de Alho' },
  { id: 'cloth_foam', label: 'Espuma / Tecido' },
  { id: 'gasoline_can', label: 'Galões de Gasolina' },
  { id: 'canned_food', label: 'Enlatados' },
  { id: 'frozen_steak', label: 'Costeletas Congeladas' },
  { id: 'water_bottle', label: 'Água' },
  { id: 'whiskey', label: 'Uísque' },
  { id: 'bandage', label: 'Bandagens' }
];

const RECIPES: readonly RecipeMeta[] = [
  {
    id: 'craft_stake',
    title: 'Estaca',
    costLabel: '1 Tábua → 2 Estacas',
    canCraft: (s) => s.inventory.wood_plank >= 1
  },
  {
    id: 'craft_garlic_necklace',
    title: 'Colar de Alho',
    costLabel: '2 Bulbos de Alho → 1 Colar',
    canCraft: (s) => s.inventory.garlic_bulb >= 2
  },
  {
    id: 'craft_soundproofing',
    title: 'Isolamento Acústico',
    costLabel: '3 Tábuas + 2 Espumas (-75% dreno noturno)',
    canCraft: (s) =>
      !s.house.soundproofingInstalled &&
      s.inventory.wood_plank >= 3 &&
      s.inventory.cloth_foam >= 2,
    alreadyDone: (s) => s.house.soundproofingInstalled
  },
  {
    id: 'cook_steak',
    title: 'Cozinhar Costeleta',
    costLabel: '1 Costeleta Congelada → Fome + Sanidade',
    canCraft: (s) => s.inventory.frozen_steak >= 1
  }
];

const WEATHER_LABELS: Record<WeatherType, string> = {
  CLEAR: 'Céu Limpo',
  OVERCAST: 'Nublado',
  DUST_STORM: 'Tempestade de Poeira'
};

const PHASE_LABELS: Record<DayPhase, string> = {
  DAWN: 'Amanhecer',
  DAY: 'Dia',
  DUSK: 'Crepúsculo',
  NIGHT: 'Noite'
};

export class HudController {
  private readonly bus: TypedEventBus;
  private readonly root: HTMLElement;
  private readonly options: HudControllerOptions;
  private readonly unsubs: Array<() => void> = [];
  private readonly domCleanups: Array<() => void> = [];

  private latestState: GameState | null = null;
  private narrativeEntries: NarrativeEntry[] = [];
  private nextNarrativeId = 1;
  private drawerOpen = false;
  private audioMuted = false;

  // Cached DOM references
  private shellEl!: HTMLDivElement;
  private dayEl!: HTMLSpanElement;
  private weatherBadgeEl!: HTMLSpanElement;
  private watchFaceEl!: HTMLDivElement;
  private watchTimeEl!: HTMLSpanElement;
  private windBtnEl!: HTMLButtonElement;
  private sunBoxEl!: HTMLDivElement;
  private sunPhaseEl!: HTMLSpanElement;
  private sunPctEl!: HTMLSpanElement;
  private sunFillEl!: HTMLDivElement;

  private vitalFills!: Record<'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina', HTMLDivElement>;
  private vitalVals!: Record<'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina', HTMLSpanElement>;
  private doorBadgeEl!: HTMLSpanElement;
  private generatorBadgeEl!: HTMLSpanElement;
  private turntableBadgeEl!: HTMLSpanElement;
  private hangoverBadgeEl!: HTMLSpanElement;
  private peepholeBadgeEl!: HTMLSpanElement;
  private draggingBadgeEl!: HTMLSpanElement;
  private soundproofBadgeEl!: HTMLSpanElement;
  private corpsesBadgeEl!: HTMLSpanElement;

  private narrativeListEl!: HTMLUListElement;

  private promptPillEl!: HTMLDivElement;
  private promptMainEl!: HTMLSpanElement;
  private promptSecondaryEl!: HTMLSpanElement;

  private toolBtns!: Record<EquippedTool, HTMLButtonElement>;
  private toolCounts!: Record<EquippedTool, HTMLSpanElement>;
  private quickCounts!: Record<'whiskey' | 'canned_food' | 'water_bottle' | 'bandage', HTMLSpanElement>;
  private audioBtnEl!: HTMLButtonElement;
  private audioStatusEl!: HTMLSpanElement;
  private craftToggleBtnEl!: HTMLButtonElement;

  private drawerEl!: HTMLDivElement;
  private drawerCloseBtnEl!: HTMLButtonElement;
  private inventoryQtyEls = new Map<ItemId, HTMLSpanElement>();
  private craftButtons = new Map<CraftingRecipeId, { btn: HTMLButtonElement; cost: HTMLDivElement }>();

  private titleOverlayEl!: HTMLDivElement;
  private startBtnEl!: HTMLButtonElement;

  private gameOverOverlayEl!: HTMLDivElement;
  private gameOverCauseEl!: HTMLParagraphElement;
  private gameOverDaysEl!: HTMLParagraphElement;
  private restartBtnEl!: HTMLButtonElement;

  constructor(bus: TypedEventBus, options: HudControllerOptions = {}) {
    this.bus = bus;
    this.options = options;

    const targetRoot = options.root ?? document.getElementById('hud-root');
    if (!targetRoot) {
      throw new Error('HudController: #hud-root element not found in DOM.');
    }
    this.root = targetRoot;

    if (options.audio) {
      this.audioMuted = options.audio.isMuted();
    }

    this.buildDOM();
    this.bindDOMEvents();
    this.bindBusEvents();
    this.setAudioMuted(this.audioMuted);
  }

  update(state: GameState): void {
    this.latestState = state;

    // Overlays visibility
    const showTitle = !state.started;
    const showGameOver = state.started && !state.survival.alive;
    this.titleOverlayEl.classList.toggle('is-hidden', !showTitle);
    this.gameOverOverlayEl.classList.toggle('is-hidden', !showGameOver);

    if (showGameOver) {
      const isInsanity = state.survival.gameOverReason === 'INSANITY';
      this.gameOverCauseEl.textContent = isInsanity
        ? 'Causa: Colapso Mental / Sanidade — A solidão e o cerco noturno quebraram sua mente.'
        : 'Causa: Morte Física — Você sucumbiu às feridas na Rua Cimarron.';
      this.gameOverDaysEl.textContent = `Dias sobrevividos: ${state.time.day}`;
    }

    // Watch & Weather
    this.dayEl.textContent = `DIA ${state.time.day}`;
    this.watchTimeEl.textContent = formatClock(state.time.watchDisplayMinutes);
    this.watchFaceEl.classList.toggle('is-stopped', state.time.watchStopped);

    const weather = state.time.weather;
    this.weatherBadgeEl.textContent = WEATHER_LABELS[weather];
    this.weatherBadgeEl.className = 'hud-weather-badge';
    if (weather === 'OVERCAST') {
      this.weatherBadgeEl.classList.add('weather-overcast');
    } else if (weather === 'DUST_STORM') {
      this.weatherBadgeEl.classList.add('weather-dust');
    }

    const isOvercast = weather === 'OVERCAST';
    this.sunBoxEl.classList.toggle('is-overcast', isOvercast);
    if (!isOvercast) {
      this.sunPhaseEl.textContent = `Sol: ${PHASE_LABELS[state.time.phase]}`;
      if (state.time.isDaylight) {
        const daySpan = NIGHT_MINUTE - DAWN_MINUTE;
        const pct = Math.max(
          0,
          Math.min(100, ((state.time.timeOfDayMinutes - DAWN_MINUTE) / daySpan) * 100)
        );
        this.sunFillEl.style.width = `${pct.toFixed(1)}%`;
        this.sunFillEl.classList.remove('is-night');
        const minsLeft = Math.max(0, Math.round(NIGHT_MINUTE - state.time.timeOfDayMinutes));
        const hrs = Math.floor(minsLeft / 60);
        const mins = minsLeft % 60;
        this.sunPctEl.textContent = `-${hrs}h${mins.toString().padStart(2, '0')}m p/ noite`;
      } else {
        const nightSpan = MINUTES_PER_DAY - NIGHT_MINUTE + DAWN_MINUTE;
        const elapsedNight =
          state.time.timeOfDayMinutes >= NIGHT_MINUTE
            ? state.time.timeOfDayMinutes - NIGHT_MINUTE
            : state.time.timeOfDayMinutes + (MINUTES_PER_DAY - NIGHT_MINUTE);
        const pct = Math.max(0, Math.min(100, (elapsedNight / nightSpan) * 100));
        this.sunFillEl.style.width = `${pct.toFixed(1)}%`;
        this.sunFillEl.classList.add('is-night');
        this.sunPctEl.textContent = 'Noite';
      }
    }

    // Vitals
    this.updateVitalBar('hp', state.survival.hp, 25);
    this.updateVitalBar('sanity', state.survival.sanity, 30);
    this.updateVitalBar('hunger', state.survival.hunger, 20);
    this.updateVitalBar('thirst', state.survival.thirst, 20);
    this.updateVitalBar('stamina', state.survival.stamina, 15);

    // House Status Badges
    this.doorBadgeEl.textContent = state.house.doorBarred
      ? 'Porta: Trancada'
      : 'Porta: Destrancada';
    this.doorBadgeEl.className = `hud-badge ${
      state.house.doorBarred
        ? 'badge-ok'
        : state.time.isDaylight
          ? 'badge-warn'
          : 'badge-danger'
    }`;

    const fuelPct = Math.max(0, Math.round(state.house.generatorFuel));
    this.generatorBadgeEl.textContent = state.house.generatorRunning
      ? `Gerador: ON (${fuelPct}%)`
      : `Gerador: OFF (${fuelPct}%)`;
    this.generatorBadgeEl.className = `hud-badge ${
      state.house.generatorRunning && fuelPct > 20
        ? 'badge-ok'
        : fuelPct <= 20
          ? 'badge-danger'
          : 'badge-warn'
    }`;

    const vinylPlaying = state.house.generatorRunning && state.house.turntablePlaying;
    this.turntableBadgeEl.textContent = vinylPlaying ? 'Vitrola: Tocando' : 'Vitrola: Desligada';
    this.turntableBadgeEl.className = `hud-badge ${vinylPlaying ? 'badge-ok' : ''}`;

    this.hangoverBadgeEl.style.display = state.survival.hangoverActive ? 'inline-block' : 'none';

    if (state.survival.staringPeepholeSeconds > 0) {
      this.peepholeBadgeEl.style.display = 'inline-block';
      this.peepholeBadgeEl.textContent = `Vigia: ${Math.floor(state.survival.staringPeepholeSeconds)}s`;
      this.peepholeBadgeEl.className = `hud-badge ${
        state.survival.staringPeepholeSeconds > 5 ? 'badge-danger' : 'badge-warn'
      }`;
    } else {
      this.peepholeBadgeEl.style.display = 'none';
    }

    this.draggingBadgeEl.style.display = state.survival.draggingVampireId ? 'inline-block' : 'none';
    this.soundproofBadgeEl.style.display = state.house.soundproofingInstalled
      ? 'inline-block'
      : 'none';

    if (state.house.corpsesOnSidewalk > 0) {
      this.corpsesBadgeEl.style.display = 'inline-block';
      this.corpsesBadgeEl.textContent = `Corpos: ${state.house.corpsesOnSidewalk}`;
    } else {
      this.corpsesBadgeEl.style.display = 'none';
    }

    // Hotbar active tool + counts
    const equipped = state.survival.equippedTool;
    (Object.keys(this.toolBtns) as EquippedTool[]).forEach((tool) => {
      this.toolBtns[tool].classList.toggle('is-active', tool === equipped);
    });
    this.toolCounts.stake_hammer.textContent = `${state.inventory.stake} est.`;
    this.toolCounts.pistol.textContent = `${state.inventory.pistol_ammo} mun.`;
    this.toolCounts.repair_hammer.textContent = `${state.inventory.wood_plank} táb.`;

    this.quickCounts.whiskey.textContent = `${state.inventory.whiskey}`;
    this.quickCounts.canned_food.textContent = `${state.inventory.canned_food}`;
    this.quickCounts.water_bottle.textContent = `${state.inventory.water_bottle}`;
    this.quickCounts.bandage.textContent = `${state.inventory.bandage}`;

    // Drawer inventory & crafting availability
    for (const item of INVENTORY_LABELS) {
      const qtyEl = this.inventoryQtyEls.get(item.id);
      if (qtyEl) {
        qtyEl.textContent = `${state.inventory[item.id]}`;
      }
    }

    for (const recipe of RECIPES) {
      const entry = this.craftButtons.get(recipe.id);
      if (!entry) continue;
      const done = recipe.alreadyDone?.(state) ?? false;
      entry.btn.disabled = done || !recipe.canCraft(state);
      entry.btn.textContent = done ? 'Instalado' : 'Produzir';
      if (recipe.id === 'cook_steak' && state.house.frozenFoodSpoiled) {
        entry.cost.textContent = 'AVISO: Freezer desligado estragou a carne!';
      } else {
        entry.cost.textContent = recipe.costLabel;
      }
    }
  }

  setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    this.audioBtnEl.classList.toggle('is-muted', muted);
    this.audioStatusEl.textContent = muted ? 'OFF' : 'ON';
  }

  dispose(): void {
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;

    for (const cleanup of this.domCleanups) {
      cleanup();
    }
    this.domCleanups.length = 0;

    this.root.replaceChildren();
  }

  private updateVitalBar(
    key: 'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina',
    value: number,
    criticalThreshold: number
  ): void {
    const clamped = Math.max(0, Math.min(100, value));
    const fill = this.vitalFills[key];
    fill.style.width = `${clamped.toFixed(0)}%`;
    fill.classList.toggle('is-critical', clamped <= criticalThreshold);
    this.vitalVals[key].textContent = `${Math.round(clamped)}`;
  }

  private pushNarrative(text: string, severity: NarrativeSeverity, timestamp?: string): void {
    const timeLabel =
      timestamp ??
      (this.latestState ? formatClock(this.latestState.time.timeOfDayMinutes) : '05:30');
    this.narrativeEntries.push({
      id: this.nextNarrativeId++,
      timestamp: timeLabel,
      text,
      severity
    });
    if (this.narrativeEntries.length > MAX_NARRATIVE_ITEMS) {
      this.narrativeEntries = this.narrativeEntries.slice(-MAX_NARRATIVE_ITEMS);
    }
    this.renderNarrative();
  }

  private renderNarrative(): void {
    const frag = document.createDocumentFragment();
    for (const entry of this.narrativeEntries) {
      const li = document.createElement('li');
      li.className = `hud-narrative-item sev-${entry.severity}`;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'hud-narrative-time';
      timeSpan.textContent = `[${entry.timestamp}]`;

      const textSpan = document.createElement('span');
      textSpan.textContent = entry.text;

      li.append(timeSpan, textSpan);
      frag.appendChild(li);
    }
    this.narrativeListEl.replaceChildren(frag);
    this.narrativeListEl.scrollTop = this.narrativeListEl.scrollHeight;
  }

  private setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerEl.classList.toggle('is-hidden', !open);
    this.craftToggleBtnEl.classList.toggle('is-active', open);
  }

  private setPrompt(prompt: InteractablePrompt | null): void {
    if (!prompt) {
      this.promptPillEl.classList.add('is-hidden');
      return;
    }
    this.promptPillEl.classList.remove('is-hidden');
    const hasBracketPrefix = /^\[[^\]]+\]\s*/.test(prompt.label);
    this.promptMainEl.textContent = hasBracketPrefix
      ? prompt.label
      : `[${prompt.keyHint}] ${prompt.label}`;
    this.promptSecondaryEl.textContent = prompt.secondaryHint ?? '';
    this.promptSecondaryEl.style.display = prompt.secondaryHint ? 'inline' : 'none';
  }

  private handleToggleAudio(): void {
    if (this.options.onToggleMute) {
      const next = this.options.onToggleMute();
      this.setAudioMuted(next);
      return;
    }
    if (this.options.audio) {
      const next = this.options.audio.toggleMute();
      this.setAudioMuted(next);
      return;
    }
    this.setAudioMuted(!this.audioMuted);
  }

  private addDomListener<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    type: K,
    listener: (ev: GlobalEventHandlersEventMap[K]) => void
  ): void {
    const wrapped = listener as EventListener;
    target.addEventListener(type, wrapped);
    this.domCleanups.push(() => target.removeEventListener(type, wrapped));
  }

  private bindBusEvents(): void {
    this.unsubs.push(
      this.bus.on('narrative:log', (payload) => {
        this.pushNarrative(payload.text, payload.severity, payload.timestamp);
      }),
      this.bus.on('vampire:taunt', (payload) => {
        this.pushNarrative(`Ben Cortman: "${payload.text}"`, 'taunt');
      }),
      this.bus.on('ui:promptChanged', (payload) => {
        this.setPrompt(payload.prompt);
      }),
      this.bus.on('ui:toggleCraftModal', (payload) => {
        const next = payload.open ?? !this.drawerOpen;
        this.setDrawerOpen(next);
      }),
      this.bus.on('time:dayStarted', (payload) => {
        if (payload.day === 1) {
          this.narrativeEntries = [];
          this.renderNarrative();
        }
      })
    );
  }

  private bindDOMEvents(): void {
    this.addDomListener(this.windBtnEl, 'click', () => {
      this.bus.emit('ui:windWatchRequested', {});
    });

    (Object.keys(this.toolBtns) as EquippedTool[]).forEach((tool) => {
      this.addDomListener(this.toolBtns[tool], 'click', () => {
        this.bus.emit('ui:toolSelected', { tool });
      });
    });

    const quickMap: Array<{
      key: 'whiskey' | 'canned_food' | 'water_bottle' | 'bandage';
      btn: HTMLButtonElement;
    }> = [
      { key: 'whiskey', btn: this.quickCounts.whiskey.closest('button')! },
      { key: 'canned_food', btn: this.quickCounts.canned_food.closest('button')! },
      { key: 'water_bottle', btn: this.quickCounts.water_bottle.closest('button')! },
      { key: 'bandage', btn: this.quickCounts.bandage.closest('button')! }
    ];

    for (const item of quickMap) {
      this.addDomListener(item.btn, 'click', () => {
        this.bus.emit('ui:consumeRequested', { itemId: item.key });
      });
    }

    this.addDomListener(this.audioBtnEl, 'click', () => {
      this.handleToggleAudio();
    });

    this.addDomListener(this.craftToggleBtnEl, 'click', () => {
      this.setDrawerOpen(!this.drawerOpen);
    });

    this.addDomListener(this.drawerCloseBtnEl, 'click', () => {
      this.setDrawerOpen(false);
    });

    for (const recipe of RECIPES) {
      const entry = this.craftButtons.get(recipe.id);
      if (!entry) continue;
      this.addDomListener(entry.btn, 'click', () => {
        this.bus.emit('ui:craftRequested', { recipeId: recipe.id });
      });
    }

    this.addDomListener(this.startBtnEl, 'click', () => {
      this.bus.emit('ui:startRequested', {});
    });

    this.addDomListener(this.restartBtnEl, 'click', () => {
      this.narrativeEntries = [];
      this.renderNarrative();
      this.setDrawerOpen(false);
      this.bus.emit('ui:restartRequested', {});
    });

    this.addDomListener(window, 'keydown', (ev: KeyboardEvent) => {
      if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const state = this.latestState;
      if (!state || !state.started || !state.survival.alive) return;

      const key = ev.key.toLowerCase();
      switch (key) {
        case '1':
          this.bus.emit('ui:toolSelected', { tool: 'stake_hammer' });
          break;
        case '2':
          this.bus.emit('ui:toolSelected', { tool: 'pistol' });
          break;
        case '3':
          this.bus.emit('ui:toolSelected', { tool: 'repair_hammer' });
          break;
        case 'q':
          this.bus.emit('ui:consumeRequested', { itemId: 'whiskey' });
          break;
        case 'h':
          this.bus.emit('ui:consumeRequested', { itemId: 'canned_food' });
          break;
        case 'j':
          this.bus.emit('ui:consumeRequested', { itemId: 'water_bottle' });
          break;
        case 'k':
          this.bus.emit('ui:consumeRequested', { itemId: 'bandage' });
          break;
        case 'r':
          this.bus.emit('ui:windWatchRequested', {});
          break;
        case 'm':
          this.handleToggleAudio();
          break;
        case 'c':
          this.setDrawerOpen(!this.drawerOpen);
          break;
        case 'escape':
          if (this.drawerOpen) {
            this.setDrawerOpen(false);
          }
          break;
      }
    });
  }

  private buildDOM(): void {
    this.root.replaceChildren();

    this.shellEl = document.createElement('div');
    this.shellEl.className = 'hud-shell';

    // 1. Top-Left Watch & Weather Panel
    const watchPanel = document.createElement('section');
    watchPanel.className = 'hud-panel hud-watch-panel';

    const watchHeader = document.createElement('div');
    watchHeader.className = 'hud-panel-header';
    this.dayEl = document.createElement('span');
    this.dayEl.className = 'hud-day-label';
    this.dayEl.textContent = 'DIA 1';

    this.weatherBadgeEl = document.createElement('span');
    this.weatherBadgeEl.className = 'hud-weather-badge';
    this.weatherBadgeEl.textContent = 'Céu Limpo';
    watchHeader.append(this.dayEl, this.weatherBadgeEl);

    const watchRow = document.createElement('div');
    watchRow.className = 'hud-watch-row';

    this.watchFaceEl = document.createElement('div');
    this.watchFaceEl.className = 'hud-watch-face';
    const tickDot = document.createElement('span');
    tickDot.className = 'hud-watch-tick';
    this.watchTimeEl = document.createElement('span');
    this.watchTimeEl.className = 'hud-watch-time';
    this.watchTimeEl.textContent = '05:30';
    const stoppedHint = document.createElement('span');
    stoppedHint.className = 'hud-watch-stopped-hint';
    stoppedHint.textContent = 'coroa';
    this.watchFaceEl.append(tickDot, this.watchTimeEl, stoppedHint);

    this.windBtnEl = document.createElement('button');
    this.windBtnEl.type = 'button';
    this.windBtnEl.className = 'hud-btn';
    this.windBtnEl.textContent = '[R] Dar Corda';
    watchRow.append(this.watchFaceEl, this.windBtnEl);

    this.sunBoxEl = document.createElement('div');
    this.sunBoxEl.className = 'hud-sun-box';

    const sunVisual = document.createElement('div');
    sunVisual.className = 'hud-sun-visual';
    const sunMeta = document.createElement('div');
    sunMeta.className = 'hud-sun-meta';
    this.sunPhaseEl = document.createElement('span');
    this.sunPhaseEl.textContent = 'Sol: Amanhecer';
    this.sunPctEl = document.createElement('span');
    this.sunPctEl.textContent = '-12h50m';
    sunMeta.append(this.sunPhaseEl, this.sunPctEl);

    const sunTrack = document.createElement('div');
    sunTrack.className = 'hud-sun-track';
    this.sunFillEl = document.createElement('div');
    this.sunFillEl.className = 'hud-sun-fill';
    sunTrack.appendChild(this.sunFillEl);
    sunVisual.append(sunMeta, sunTrack);

    const overcastMsg = document.createElement('div');
    overcastMsg.className = 'hud-sun-overcast';
    overcastMsg.textContent = 'Céu encoberto — confie no relógio';

    this.sunBoxEl.append(sunVisual, overcastMsg);
    watchPanel.append(watchHeader, watchRow, this.sunBoxEl);

    // 2. Top-Right Vitals & House Status Panel
    const vitalsPanel = document.createElement('section');
    vitalsPanel.className = 'hud-panel hud-vitals-panel';

    const vitalsHeader = document.createElement('div');
    vitalsHeader.className = 'hud-panel-header';
    const vitalsTitle = document.createElement('span');
    vitalsTitle.className = 'hud-title-tag';
    vitalsTitle.textContent = 'Robert Neville — Casa';
    vitalsHeader.appendChild(vitalsTitle);

    const vitalsList = document.createElement('div');
    vitalsList.className = 'hud-vitals-list';

    const vitalDefs: Array<{
      key: 'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina';
      label: string;
    }> = [
      { key: 'hp', label: 'Saúde' },
      { key: 'sanity', label: 'Sanidade' },
      { key: 'hunger', label: 'Fome' },
      { key: 'thirst', label: 'Sede' },
      { key: 'stamina', label: 'Energia' }
    ];

    this.vitalFills = {} as Record<'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina', HTMLDivElement>;
    this.vitalVals = {} as Record<'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina', HTMLSpanElement>;

    for (const def of vitalDefs) {
      const row = document.createElement('div');
      row.className = 'hud-vital-row';

      const lbl = document.createElement('span');
      lbl.className = 'hud-vital-label';
      lbl.textContent = def.label;

      const bar = document.createElement('div');
      bar.className = 'hud-vital-bar';
      const fill = document.createElement('div');
      fill.className = `hud-vital-fill bar-${def.key}`;
      bar.appendChild(fill);

      const val = document.createElement('span');
      val.className = 'hud-vital-val';
      val.textContent = '100';

      this.vitalFills[def.key] = fill;
      this.vitalVals[def.key] = val;

      row.append(lbl, bar, val);
      vitalsList.appendChild(row);
    }

    const badgesRow = document.createElement('div');
    badgesRow.className = 'hud-status-badges';

    this.doorBadgeEl = this.createBadge('Porta: Destrancada');
    this.generatorBadgeEl = this.createBadge('Gerador: ON (75%)');
    this.turntableBadgeEl = this.createBadge('Vitrola: Desligada');
    this.hangoverBadgeEl = this.createBadge('RESSACA', 'badge-danger');
    this.hangoverBadgeEl.style.display = 'none';
    this.peepholeBadgeEl = this.createBadge('Vigia: 0s', 'badge-warn');
    this.peepholeBadgeEl.style.display = 'none';
    this.draggingBadgeEl = this.createBadge('Arrastando Corpo', 'badge-warn');
    this.draggingBadgeEl.style.display = 'none';
    this.soundproofBadgeEl = this.createBadge('Isolamento Acústico', 'badge-ok');
    this.soundproofBadgeEl.style.display = 'none';
    this.corpsesBadgeEl = this.createBadge('Corpos: 0', 'badge-danger');
    this.corpsesBadgeEl.style.display = 'none';

    badgesRow.append(
      this.doorBadgeEl,
      this.generatorBadgeEl,
      this.turntableBadgeEl,
      this.hangoverBadgeEl,
      this.peepholeBadgeEl,
      this.draggingBadgeEl,
      this.soundproofBadgeEl,
      this.corpsesBadgeEl
    );

    vitalsPanel.append(vitalsHeader, vitalsList, badgesRow);

    // 3. Bottom-Left Narrative Feed
    const narrativePanel = document.createElement('section');
    narrativePanel.className = 'hud-panel hud-narrative-panel';
    const narrativeHeader = document.createElement('div');
    narrativeHeader.className = 'hud-panel-header';
    const narrativeTitle = document.createElement('span');
    narrativeTitle.className = 'hud-title-tag';
    narrativeTitle.textContent = 'Diário — Rua Cimarron';
    narrativeHeader.appendChild(narrativeTitle);

    this.narrativeListEl = document.createElement('ul');
    this.narrativeListEl.className = 'hud-narrative-list';
    narrativePanel.append(narrativeHeader, this.narrativeListEl);

    // 4. Bottom-Center Action Bar + Contextual Prompt
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'hud-bottom-center';

    this.promptPillEl = document.createElement('div');
    this.promptPillEl.className = 'hud-prompt-pill is-hidden';
    this.promptMainEl = document.createElement('span');
    this.promptSecondaryEl = document.createElement('span');
    this.promptSecondaryEl.className = 'hud-prompt-secondary';
    this.promptPillEl.append(this.promptMainEl, this.promptSecondaryEl);

    const actionBar = document.createElement('div');
    actionBar.className = 'hud-panel hud-action-bar';

    const toolsGroup = document.createElement('div');
    toolsGroup.className = 'hud-hotbar-group';

    const stakeSlot = this.createSlotButton('[1]', 'Estaca+Martelo', '3 est.');
    const pistolSlot = this.createSlotButton('[2]', 'Pistola', '12 mun.');
    const repairSlot = this.createSlotButton('[3]', 'Reparo', '4 táb.');

    this.toolBtns = {
      stake_hammer: stakeSlot.btn,
      pistol: pistolSlot.btn,
      repair_hammer: repairSlot.btn
    };
    this.toolCounts = {
      stake_hammer: stakeSlot.count,
      pistol: pistolSlot.count,
      repair_hammer: repairSlot.count
    };
    toolsGroup.append(stakeSlot.btn, pistolSlot.btn, repairSlot.btn);

    const divider = document.createElement('div');
    divider.className = 'hud-hotbar-divider';

    const quickGroup = document.createElement('div');
    quickGroup.className = 'hud-hotbar-group';

    const whiskeySlot = this.createSlotButton('[Q]', 'Uísque', '2');
    const foodSlot = this.createSlotButton('[H]', 'Comida', '3');
    const waterSlot = this.createSlotButton('[J]', 'Água', '4');
    const bandageSlot = this.createSlotButton('[K]', 'Bandagem', '2');
    const audioSlot = this.createSlotButton('[M]', 'Áudio', 'ON');
    const craftSlot = this.createSlotButton('[C]', 'Bancada', 'Inv');

    this.quickCounts = {
      whiskey: whiskeySlot.count,
      canned_food: foodSlot.count,
      water_bottle: waterSlot.count,
      bandage: bandageSlot.count
    };
    this.audioBtnEl = audioSlot.btn;
    this.audioStatusEl = audioSlot.count;
    this.craftToggleBtnEl = craftSlot.btn;

    quickGroup.append(
      whiskeySlot.btn,
      foodSlot.btn,
      waterSlot.btn,
      bandageSlot.btn,
      audioSlot.btn,
      craftSlot.btn
    );

    actionBar.append(toolsGroup, divider, quickGroup);
    bottomCenter.append(this.promptPillEl, actionBar);

    this.shellEl.append(watchPanel, vitalsPanel, narrativePanel, bottomCenter);

    // 5. Crafting & Inventory Drawer
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'hud-drawer is-hidden';

    const drawerHeader = document.createElement('div');
    drawerHeader.className = 'hud-panel-header';
    const drawerTitle = document.createElement('span');
    drawerTitle.className = 'hud-day-label';
    drawerTitle.textContent = 'BANCADA & INVENTÁRIO';
    this.drawerCloseBtnEl = document.createElement('button');
    this.drawerCloseBtnEl.type = 'button';
    this.drawerCloseBtnEl.className = 'hud-btn';
    this.drawerCloseBtnEl.textContent = '[C] Fechar';
    drawerHeader.append(drawerTitle, this.drawerCloseBtnEl);

    const drawerGrid = document.createElement('div');
    drawerGrid.className = 'hud-drawer-grid';

    // Inventory column
    const invCol = document.createElement('div');
    const invHeading = document.createElement('h3');
    invHeading.className = 'hud-section-title';
    invHeading.textContent = 'Suprimentos';
    const invGrid = document.createElement('div');
    invGrid.className = 'hud-inventory-grid';

    for (const item of INVENTORY_LABELS) {
      const nameEl = document.createElement('span');
      nameEl.className = 'hud-inv-name';
      nameEl.textContent = item.label;
      const qtyEl = document.createElement('span');
      qtyEl.className = 'hud-inv-qty';
      qtyEl.textContent = '0';
      this.inventoryQtyEls.set(item.id, qtyEl);
      invGrid.append(nameEl, qtyEl);
    }
    invCol.append(invHeading, invGrid);

    // Crafting column
    const craftCol = document.createElement('div');
    const craftHeading = document.createElement('h3');
    craftHeading.className = 'hud-section-title';
    craftHeading.textContent = 'Produção & Preparo';
    const craftList = document.createElement('div');
    craftList.className = 'hud-craft-list';

    for (const recipe of RECIPES) {
      const card = document.createElement('div');
      card.className = 'hud-craft-card';

      const info = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'hud-craft-name';
      name.textContent = recipe.title;
      const cost = document.createElement('div');
      cost.className = 'hud-craft-cost';
      cost.textContent = recipe.costLabel;
      info.append(name, cost);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn';
      btn.textContent = 'Produzir';

      this.craftButtons.set(recipe.id, { btn, cost });
      card.append(info, btn);
      craftList.appendChild(card);
    }
    craftCol.append(craftHeading, craftList);

    drawerGrid.append(invCol, craftCol);
    this.drawerEl.append(drawerHeader, drawerGrid);

    // 6. Title Screen Overlay
    this.titleOverlayEl = document.createElement('div');
    this.titleOverlayEl.className = 'hud-overlay';
    const titleCard = document.createElement('div');
    titleCard.className = 'hud-modal-card';

    const bookTitle = document.createElement('h1');
    bookTitle.className = 'hud-book-title';
    bookTitle.textContent = 'EU SOU A LENDA';

    const subtitle = document.createElement('p');
    subtitle.className = 'hud-book-subtitle';
    subtitle.textContent = 'Rua Cimarron — Compton, Los Angeles, 1976';

    const premise = document.createElement('p');
    premise.className = 'hud-premise';
    premise.textContent =
      'Você é Robert Neville, o último homem vivo em Los Angeles. De dia, cace vampiros em coma e repare as tábuas da casa antes que o sol se ponha. À noite, tranque a barra de ferro, mantenha o alho e o gerador acesos e resista ao cerco de Ben Cortman.';

    const controlsGrid = document.createElement('div');
    controlsGrid.className = 'hud-controls-grid';
    const controls: Array<[string, string]> = [
      ['WASD / Setas', 'Mover Robert Neville'],
      ['E', 'Interagir (Porta, Janelas, Pia, Cama)'],
      ['F', 'Arrastar / Soltar corpo p/ o sol'],
      ['Espaço / Clique', 'Atacar (Estaca ou Pistola)'],
      ['1 / 2 / 3', 'Estaca, Pistola, Martelo Reparo'],
      ['Q / H / J / K', 'Uísque, Comida, Água, Bandagem'],
      ['C / M', 'Bancada & Inventário / Áudio'],
      ['R', 'Dar corda no relógio de pulso']
    ];
    for (const [k, desc] of controls) {
      const row = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = k;
      row.append(strong, document.createTextNode(` — ${desc}`));
      controlsGrid.appendChild(row);
    }

    this.startBtnEl = document.createElement('button');
    this.startBtnEl.type = 'button';
    this.startBtnEl.className = 'hud-btn hud-btn-primary';
    this.startBtnEl.textContent = '[INICIAR SOBREVIVÊNCIA]';

    titleCard.append(bookTitle, subtitle, premise, controlsGrid, this.startBtnEl);
    this.titleOverlayEl.appendChild(titleCard);

    // 7. Game Over Overlay
    this.gameOverOverlayEl = document.createElement('div');
    this.gameOverOverlayEl.className = 'hud-overlay is-hidden';
    const goCard = document.createElement('div');
    goCard.className = 'hud-modal-card';

    const goTitle = document.createElement('h2');
    goTitle.className = 'hud-gameover-title';
    goTitle.textContent = 'FIM DA LINHA';

    this.gameOverCauseEl = document.createElement('p');
    this.gameOverCauseEl.className = 'hud-gameover-cause';
    this.gameOverCauseEl.textContent = '';

    this.gameOverDaysEl = document.createElement('p');
    this.gameOverDaysEl.className = 'hud-gameover-days';
    this.gameOverDaysEl.textContent = '';

    this.restartBtnEl = document.createElement('button');
    this.restartBtnEl.type = 'button';
    this.restartBtnEl.className = 'hud-btn hud-btn-primary';
    this.restartBtnEl.textContent = '[REINICIAR]';

    goCard.append(goTitle, this.gameOverCauseEl, this.gameOverDaysEl, this.restartBtnEl);
    this.gameOverOverlayEl.appendChild(goCard);

    this.root.append(this.shellEl, this.drawerEl, this.titleOverlayEl, this.gameOverOverlayEl);
  }

  private createBadge(text: string, extraClass = ''): HTMLSpanElement {
    const span = document.createElement('span');
    span.className = extraClass ? `hud-badge ${extraClass}` : 'hud-badge';
    span.textContent = text;
    return span;
  }

  private createSlotButton(
    keyText: string,
    labelText: string,
    countText: string
  ): { btn: HTMLButtonElement; count: HTMLSpanElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-btn hud-slot-btn';

    const key = document.createElement('span');
    key.className = 'hud-slot-key';
    key.textContent = keyText;

    const label = document.createElement('span');
    label.textContent = labelText;

    const count = document.createElement('span');
    count.className = 'hud-slot-count';
    count.textContent = countText;

    btn.append(key, label, count);
    return { btn, count };
  }
}
