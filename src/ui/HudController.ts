import {
  ACT_METADATA,
  DAWN_MINUTE,
  formatClock,
  MINUTES_PER_DAY,
  NIGHT_MINUTE,
  TRAVEL_LOCATIONS
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  CampaignAct,
  CraftingRecipeId,
  EquippedTool,
  GameState,
  InteractablePrompt,
  ItemId,
  NarrativeEntry,
  NarrativeSeverity,
  WeatherType,
  WindowId
} from '../core/types';
import { ActTitleCard } from './ActTitleCard';
import { EndingScreen, type EndingScreenData } from './EndingScreen';
import {
  MicroscopeModal,
  type MicroscopeAnalyzeResult
} from './MicroscopeModal';
import './hud.css';

export interface HudAudioBridge {
  toggleMute(): boolean;
  isMuted(): boolean;
  playMicroscopeClick?(): void;
  playMicroscopeSuccess?(): void;
}

export interface HudControllerOptions {
  root?: HTMLElement | null;
  onToggleMute?: () => boolean;
  audio?: HudAudioBridge;
  onMicroscopeAnalyze?: (state: GameState, focus: number, light: number) => MicroscopeAnalyzeResult;
}

interface RecipeMeta {
  id: CraftingRecipeId;
  title: string;
  costLabel: string;
  canCraft: (state: GameState) => boolean;
  alreadyDone?: (state: GameState) => boolean;
}

type VitalKey = 'hp' | 'sanity' | 'hunger' | 'thirst' | 'stamina';

const MAX_LOG_ENTRIES = 60;
const MAX_TOAST_ENTRIES = 2;
const TOAST_LIFETIME_MS = 5800;
const TOAST_FADE_MS = 800;
const VITAL_AWAKE_MS = 2600;
const TAB_HINT_LIFETIME_MS = 6500;

const TOOL_ORDER: readonly EquippedTool[] = [
  'stake_hammer',
  'pistol',
  'repair_hammer',
  'syringe'
];

const TOOL_LABELS: Record<EquippedTool, string> = {
  stake_hammer: 'Estaca',
  pistol: 'Pistola .38',
  repair_hammer: 'Martelo',
  syringe: 'Seringa'
};

const INVENTORY_LABELS: ReadonlyArray<{ id: ItemId; label: string }> = [
  { id: 'wood_plank', label: 'Tábuas de Madeira' },
  { id: 'stake', label: 'Estacas' },
  { id: 'pistol_ammo', label: 'Munição .38' },
  { id: 'garlic_bulb', label: 'Bulbos de Alho' },
  { id: 'garlic_necklace', label: 'Colares de Alho' },
  { id: 'cloth_foam', label: 'Espuma / Tecido' },
  { id: 'gasoline_can', label: 'Galões de Gasolina' },
  { id: 'battery', label: 'Baterias' },
  { id: 'canned_food', label: 'Enlatados' },
  { id: 'frozen_steak', label: 'Costeletas Congeladas' },
  { id: 'water_bottle', label: 'Água' },
  { id: 'milk_can', label: 'Leite Condensado' },
  { id: 'whiskey', label: 'Uísque' },
  { id: 'bandage', label: 'Bandagens' },
  { id: 'syringe', label: 'Seringas' },
  { id: 'blood_sample_living', label: 'Amostra (Vivo)' },
  { id: 'blood_sample_undead', label: 'Amostra (Morto-Vivo)' },
  { id: 'medical_book', label: 'Livros Médicos' }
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
    id: 'craft_dust_shelter',
    title: 'Abrigo contra Poeira',
    costLabel: '2 Tábuas + 2 Espumas (Microscópio na tempestade)',
    canCraft: (s) =>
      !s.house.dustShelterBuilt &&
      s.inventory.wood_plank >= 2 &&
      s.inventory.cloth_foam >= 2,
    alreadyDone: (s) => s.house.dustShelterBuilt
  },
  {
    id: 'cook_steak',
    title: 'Cozinhar Costeleta',
    costLabel: '1 Costeleta Congelada → Fome + Sanidade',
    canCraft: (s) => s.inventory.frozen_steak >= 1
  }
];

const WEATHER_GLYPHS: Record<WeatherType, { symbol: string; title: string }> = {
  CLEAR: { symbol: '☀', title: 'Céu Limpo' },
  OVERCAST: { symbol: '☁', title: 'Nublado (sem pista solar)' },
  DUST_STORM: { symbol: '〰', title: 'Tempestade de Poeira' }
};

export class HudController {
  private readonly bus: TypedEventBus;
  private readonly root: HTMLElement;
  private readonly options: HudControllerOptions;
  private readonly unsubs: Array<() => void> = [];
  private readonly domCleanups: Array<() => void> = [];
  private readonly toastTimers = new Set<ReturnType<typeof setTimeout>>();

  private latestState: GameState | null = null;
  private narrativeEntries: NarrativeEntry[] = [];
  private nextNarrativeId = 1;
  private narrativeLogSeq = 0;

  private drawerOpen = false;
  private helpOpen = false;
  private logOpen = false;
  private audioMuted = false;

  private lastVitalValues: Partial<Record<VitalKey, number>> = {};
  private vitalActiveUntil: Record<VitalKey, number> = {
    hp: 0,
    sanity: 0,
    hunger: 0,
    thirst: 0,
    stamina: 0
  };
  private clusterAwakeUntil = 0;
  private tabHintTimer: ReturnType<typeof setTimeout> | null = null;
  private lastShownAct: CampaignAct | null = null;

  // Sub-components
  private actTitleCard!: ActTitleCard;
  private microscopeModal!: MicroscopeModal;
  private endingScreen!: EndingScreen;

  // Minimal HUD DOM references
  private shellEl!: HTMLDivElement;
  private watchStripEl!: HTMLButtonElement;
  private watchTimeEl!: HTMLSpanElement;
  private dayShortEl!: HTMLSpanElement;
  private weatherGlyphEl!: HTMLSpanElement;
  private locationTagEl!: HTMLDivElement;
  private sunSliverEl!: HTMLDivElement;
  private sunSliverFillEl!: HTMLDivElement;
  private alertPipsEl!: HTMLDivElement;

  private vitalsClusterEl!: HTMLDivElement;
  private vitalRows!: Record<VitalKey, HTMLDivElement>;
  private vitalFills!: Record<VitalKey, HTMLDivElement>;
  private audioDotBtnEl!: HTMLButtonElement;

  private diaryToastListEl!: HTMLUListElement;

  private promptChipEl!: HTMLDivElement;
  private promptKeyEl!: HTMLSpanElement;
  private promptTextEl!: HTMLSpanElement;
  private promptSecondaryEl!: HTMLSpanElement;

  private equippedPillEl!: HTMLButtonElement;
  private equippedNameEl!: HTMLSpanElement;
  private equippedCountEl!: HTMLSpanElement;
  private tabHintEl!: HTMLDivElement;

  // Modals: Tab Help, L Log, C Bancada Drawer, Title, Game Over
  private helpModalEl!: HTMLDivElement;
  private helpCloseBtnEl!: HTMLButtonElement;
  private helpToolBtns!: Record<EquippedTool, HTMLButtonElement>;
  private helpQuickCounts!: Record<'whiskey' | 'canned_food' | 'water_bottle' | 'bandage', HTMLSpanElement>;
  private helpAudioBtnEl!: HTMLButtonElement;
  private helpAudioStatusEl!: HTMLSpanElement;
  private helpWindBtnEl!: HTMLButtonElement;
  private helpDrawerBtnEl!: HTMLButtonElement;
  private helpLogBtnEl!: HTMLButtonElement;

  private logModalEl!: HTMLDivElement;
  private logCloseBtnEl!: HTMLButtonElement;
  private logListEl!: HTMLUListElement;

  private drawerEl!: HTMLDivElement;
  private drawerCloseBtnEl!: HTMLButtonElement;
  private inventoryQtyEls = new Map<ItemId, HTMLSpanElement>();
  private craftButtons = new Map<CraftingRecipeId, { btn: HTMLButtonElement; cost: HTMLDivElement }>();
  private doorsSummaryEl!: HTMLDivElement;
  private windowListEl!: HTMLDivElement;
  private windowRowMap = new Map<WindowId, { nameEl: HTMLSpanElement; statusEl: HTMLSpanElement }>();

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

    const showTitle = !state.started;
    const showEnding = state.started && state.phase2Hooks.ending.reached;
    const showGameOver = state.started && !state.survival.alive && !showEnding;
    const activePlay = state.started && state.survival.alive && !showEnding;

    this.shellEl.classList.toggle('is-inactive', !activePlay);
    this.titleOverlayEl.classList.toggle('is-hidden', !showTitle);
    this.gameOverOverlayEl.classList.toggle('is-hidden', !showGameOver);

    if (showEnding && !this.endingScreen.isOpen()) {
      this.closeAllModals();
      this.endingScreen.show({
        day: state.phase2Hooks.ending.day ?? state.time.day,
        kind: state.phase2Hooks.ending.kind,
        bacillusDiscovered: state.phase2Hooks.research.bacillusDiscovered,
        dogEncountered: state.phase2Hooks.dogEncountered || state.phase2Hooks.dog.state !== 'ABSENT',
        ruthMet: state.phase2Hooks.ruth.state !== 'ABSENT'
      });
    }

    this.root.classList.toggle(
      'is-hangover',
      activePlay && state.survival.hangoverActive
    );

    if (showGameOver) {
      this.closeAllModals();
      const isInsanity = state.survival.gameOverReason === 'INSANITY';
      this.gameOverCauseEl.textContent = isInsanity
        ? 'Causa: Colapso Mental / Sanidade — A solidão e o cerco noturno quebraram sua mente.'
        : 'Causa: Morte Física — Você sucumbiu às feridas na Rua Cimarron.';
      this.gameOverDaysEl.textContent = `Dias sobrevividos: ${state.time.day}`;
    }

    // 1. Top-Left: Wristwatch + Tiny Weather Glyph + Thin Sun Sliver
    this.watchTimeEl.textContent = formatClock(state.time.watchDisplayMinutes);
    this.dayShortEl.textContent = `D${state.time.day}`;
    // Watch stops silently per AGENTS §4.1 (no alarming badge, only subtle tick freeze)
    this.watchStripEl.classList.toggle('is-stopped', state.time.watchStopped);

    const weather = state.time.weather;
    const isNightClear = !state.time.isDaylight && weather === 'CLEAR';
    const glyph = isNightClear
      ? { symbol: '☾', title: 'Noite Limpa' }
      : WEATHER_GLYPHS[weather];
    this.weatherGlyphEl.textContent = glyph.symbol;
    this.weatherGlyphEl.title = glyph.title;
    this.weatherGlyphEl.className = 'hud-weather-glyph';
    if (isNightClear) {
      this.weatherGlyphEl.classList.add('weather-night');
    } else if (weather === 'OVERCAST') {
      this.weatherGlyphEl.classList.add('weather-overcast');
    } else if (weather === 'DUST_STORM') {
      this.weatherGlyphEl.classList.add('weather-dust');
    }

    const locDef = TRAVEL_LOCATIONS[state.phase2Hooks.currentLocation];
    const actMeta = ACT_METADATA[state.phase2Hooks.currentAct];
    this.locationTagEl.textContent =
      state.phase2Hooks.currentLocation === 'CIMARRON'
        ? `Ato ${actMeta.act} · Rua Cimarron`
        : locDef.name;

    const isOvercast = weather === 'OVERCAST';
    this.sunSliverEl.classList.toggle('is-overcast', isOvercast);
    if (!isOvercast) {
      if (state.time.isDaylight) {
        const daySpan = NIGHT_MINUTE - DAWN_MINUTE;
        const pct = clampPct(((state.time.timeOfDayMinutes - DAWN_MINUTE) / daySpan) * 100);
        this.sunSliverFillEl.style.width = `${pct.toFixed(1)}%`;
        this.sunSliverFillEl.classList.remove('is-night');
      } else {
        const nightSpan = MINUTES_PER_DAY - NIGHT_MINUTE + DAWN_MINUTE;
        const elapsedNight =
          state.time.timeOfDayMinutes >= NIGHT_MINUTE
            ? state.time.timeOfDayMinutes - NIGHT_MINUTE
            : state.time.timeOfDayMinutes + (MINUTES_PER_DAY - NIGHT_MINUTE);
        const pct = clampPct((elapsedNight / nightSpan) * 100);
        this.sunSliverFillEl.style.width = `${pct.toFixed(1)}%`;
        this.sunSliverFillEl.classList.add('is-night');
      }
    }

    this.renderAlertPips(state);

    // 2. Top-Right: Adaptive Thin Stat Bars
    this.updateVitals(state);

    // 3. Bottom-Right: Equipped Tool + Ammo Only
    const equipped = state.survival.equippedTool;
    this.equippedNameEl.textContent = TOOL_LABELS[equipped];
    this.equippedCountEl.textContent = this.formatEquippedAmmo(state, equipped);

    // 4. Help Overlay tool/consumable counts (if visible or ready)
    (Object.keys(this.helpToolBtns) as EquippedTool[]).forEach((tool) => {
      this.helpToolBtns[tool].classList.toggle('is-active', tool === equipped);
    });
    this.helpQuickCounts.whiskey.textContent = `x${state.inventory.whiskey}`;
    this.helpQuickCounts.canned_food.textContent = `x${state.inventory.canned_food}`;
    this.helpQuickCounts.water_bottle.textContent = `x${state.inventory.water_bottle}`;
    this.helpQuickCounts.bandage.textContent = `x${state.inventory.bandage}`;

    // 5. Bancada Drawer inventory, crafting & defenses
    this.updateDrawer(state);

    // 6. Microscope modal sync
    this.microscopeModal.update(state);
  }

  openMicroscope(state?: GameState | null): void {
    const targetState = state ?? this.latestState;
    this.actTitleCard.hide();
    this.setDrawerOpen(false);
    this.setHelpOpen(false);
    this.setLogOpen(false);
    this.microscopeModal.setOpen(true, targetState);
  }

  closeMicroscope(): void {
    this.microscopeModal.setOpen(false);
  }

  showActCard(act: CampaignAct): void {
    this.lastShownAct = act;
    this.actTitleCard.show(act);
  }

  showEnding(data: EndingScreenData): void {
    this.closeAllModals();
    this.endingScreen.show(data);
  }

  isModalOpen(): boolean {
    return (
      this.drawerOpen ||
      this.helpOpen ||
      this.logOpen ||
      this.microscopeModal.isOpen() ||
      this.endingScreen.isOpen()
    );
  }

  setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    this.audioDotBtnEl.classList.toggle('is-muted', muted);
    this.audioDotBtnEl.textContent = muted ? 'MUDO [M]' : 'SOM [M]';
    this.helpAudioBtnEl.classList.toggle('is-muted', muted);
    this.helpAudioStatusEl.textContent = muted ? 'OFF' : 'ON';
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

    for (const t of this.toastTimers) {
      clearTimeout(t);
    }
    this.toastTimers.clear();

    if (this.tabHintTimer !== null) {
      clearTimeout(this.tabHintTimer);
      this.tabHintTimer = null;
    }

    this.actTitleCard.dispose();
    this.microscopeModal.dispose();
    this.endingScreen.dispose();

    this.root.classList.remove('is-hangover');
    this.root.replaceChildren();
  }

  private closeAllModals(): void {
    this.setDrawerOpen(false);
    this.setHelpOpen(false);
    this.setLogOpen(false);
    this.microscopeModal.setOpen(false);
  }

  private formatEquippedAmmo(state: GameState, tool: EquippedTool): string {
    switch (tool) {
      case 'stake_hammer':
        return `${state.inventory.stake} est.`;
      case 'pistol':
        return `${state.inventory.pistol_ammo} mun.`;
      case 'repair_hammer':
        return `${state.inventory.wood_plank} táb.`;
      case 'syringe':
        return `${state.inventory.syringe} ser.`;
    }
  }

  private renderAlertPips(state: GameState): void {
    const pips: Array<{ text: string; cls: string }> = [];

    if (!state.house.doorBarred && !state.time.isDaylight) {
      pips.push({ text: 'Porta Aberta', cls: 'pip-danger' });
    } else if (!state.house.doorBarred && state.time.phase === 'DUSK') {
      pips.push({ text: 'Trancar Porta', cls: 'pip-warn' });
    }

    if (!state.house.backDoorBarred && !state.time.isDaylight) {
      pips.push({ text: 'Fundos Aberto', cls: 'pip-danger' });
    }

    if (!state.house.generatorRunning) {
      pips.push({ text: 'Gerador OFF', cls: 'pip-warn' });
    } else if (state.house.generatorFuel <= 18) {
      pips.push({ text: `Fuel ${Math.round(state.house.generatorFuel)}%`, cls: 'pip-danger' });
    }

    if (state.survival.hangoverActive) {
      pips.push({ text: 'Ressaca', cls: 'pip-danger' });
    }

    if (state.survival.draggingVampireId) {
      pips.push({ text: 'Arrastando', cls: 'pip-warn' });
    }

    if (state.house.corpsesOnSidewalk > 0) {
      pips.push({ text: `Corpos ${state.house.corpsesOnSidewalk}`, cls: 'pip-warn' });
    }

    if (state.survival.staringPeepholeSeconds > 3) {
      pips.push({
        text: `Vigia ${Math.floor(state.survival.staringPeepholeSeconds)}s`,
        cls: state.survival.staringPeepholeSeconds > 5 ? 'pip-danger' : 'pip-warn'
      });
    }

    if (pips.length === 0) {
      if (this.alertPipsEl.childElementCount > 0) {
        this.alertPipsEl.replaceChildren();
      }
      return;
    }

    const frag = document.createDocumentFragment();
    for (const p of pips) {
      const span = document.createElement('span');
      span.className = `hud-pip ${p.cls}`;
      span.textContent = p.text;
      frag.appendChild(span);
    }
    this.alertPipsEl.replaceChildren(frag);
  }

  private updateVitals(state: GameState): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const vals: Record<VitalKey, { val: number; crit: number; low: number }> = {
      hp: { val: state.survival.hp, crit: 25, low: 55 },
      sanity: { val: state.survival.sanity, crit: 25, low: 45 },
      hunger: { val: state.survival.hunger, crit: 20, low: 40 },
      thirst: { val: state.survival.thirst, crit: 20, low: 40 },
      stamina: { val: state.survival.stamina, crit: 15, low: 35 }
    };

    let anyAwake = false;

    (Object.keys(vals) as VitalKey[]).forEach((key) => {
      const { val, crit, low } = vals[key];
      const clamped = Math.max(0, Math.min(100, val));
      const prev = this.lastVitalValues[key];
      if (prev !== undefined && Math.abs(clamped - prev) >= 0.4) {
        this.vitalActiveUntil[key] = now + VITAL_AWAKE_MS;
        this.clusterAwakeUntil = now + VITAL_AWAKE_MS;
      }
      this.lastVitalValues[key] = clamped;

      const isCritical = clamped <= crit;
      const isLow = clamped <= low;
      const isChanging = now < this.vitalActiveUntil[key];

      if (isLow || isChanging) {
        anyAwake = true;
      }

      const row = this.vitalRows[key];
      row.classList.toggle('is-active', isChanging);
      row.classList.toggle('is-low', isLow);
      row.classList.toggle('is-critical', isCritical);

      const fill = this.vitalFills[key];
      fill.style.width = `${clamped.toFixed(0)}%`;
      fill.classList.toggle('is-critical', isCritical);
    });

    this.vitalsClusterEl.classList.toggle('is-awake', anyAwake || now < this.clusterAwakeUntil);
  }

  private updateDrawer(state: GameState): void {
    for (const item of INVENTORY_LABELS) {
      const qtyEl = this.inventoryQtyEls.get(item.id);
      if (qtyEl) {
        qtyEl.textContent = `${state.inventory[item.id] ?? 0}`;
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

    const frontTxt = state.house.doorBarred ? 'Trancada' : 'DESTRANCADA';
    const backTxt = state.house.backDoorBarred ? 'Trancada' : 'DESTRANCADA';
    const garageTxt = state.house.garageDoorClosed ? 'Fechada' : 'ABERTA';
    this.doorsSummaryEl.replaceChildren();
    const badges: Array<[string, string]> = [
      [`Porta Frente: ${frontTxt}`, state.house.doorBarred ? 'is-ok' : 'is-danger'],
      [`Porta Fundos: ${backTxt} (${Math.round(state.house.backDoorHealth)}%)`, state.house.backDoorBarred ? 'is-ok' : 'is-danger'],
      [`Garagem: ${garageTxt}`, state.house.garageDoorClosed ? 'is-ok' : 'is-warn']
    ];
    for (const [label, statusCls] of badges) {
      const chip = document.createElement('span');
      chip.className = `hud-window-row`;
      const val = document.createElement('span');
      val.className = `hud-window-val ${statusCls}`;
      val.textContent = label;
      chip.appendChild(val);
      this.doorsSummaryEl.appendChild(chip);
    }

    for (const win of Object.values(state.house.windows)) {
      let row = this.windowRowMap.get(win.id);
      if (!row) {
        const card = document.createElement('div');
        card.className = 'hud-window-row';
        const nameEl = document.createElement('span');
        nameEl.className = 'hud-window-name';
        const statusEl = document.createElement('span');
        statusEl.className = 'hud-window-val';
        card.append(nameEl, statusEl);
        this.windowListEl.appendChild(card);
        row = { nameEl, statusEl };
        this.windowRowMap.set(win.id, row);
      }
      row.nameEl.textContent = win.label;
      const woodTxt = win.breached ? 'VIOLADA' : `${Math.round(win.woodHealth)}%`;
      const garlicTxt = win.garlicFreshnessDays > 0 ? `${win.garlicFreshnessDays}d` : '0d';
      row.statusEl.textContent = `Tapume ${woodTxt} · Alho ${garlicTxt}`;
      row.statusEl.className = 'hud-window-val';
      if (win.breached || win.woodHealth <= 0 || win.garlicFreshnessDays <= 0) {
        row.statusEl.classList.add('is-danger');
      } else if (win.woodHealth < 55 || win.garlicFreshnessDays === 1) {
        row.statusEl.classList.add('is-warn');
      } else {
        row.statusEl.classList.add('is-ok');
      }
    }
  }

  private pushNarrative(text: string, severity: NarrativeSeverity, timestamp?: string): void {
    const timeLabel =
      timestamp ??
      (this.latestState ? formatClock(this.latestState.time.timeOfDayMinutes) : '05:30');
    const entry: NarrativeEntry = {
      id: this.nextNarrativeId++,
      timestamp: timeLabel,
      text,
      severity
    };

    this.narrativeEntries.push(entry);
    if (this.narrativeEntries.length > MAX_LOG_ENTRIES) {
      this.narrativeEntries = this.narrativeEntries.slice(-MAX_LOG_ENTRIES);
    }

    this.addDiaryToast(entry);
    if (this.logOpen) {
      this.renderFullLog();
    }
  }

  private pushBeatFallback(text: string, severity: NarrativeSeverity): void {
    const marker = this.narrativeLogSeq;
    queueMicrotask(() => {
      if (this.narrativeLogSeq === marker) {
        this.pushNarrative(text, severity);
      }
    });
  }

  private addDiaryToast(entry: NarrativeEntry): void {
    const li = document.createElement('li');
    li.className = `hud-diary-toast sev-${entry.severity}`;
    li.dataset.entryId = String(entry.id);
    li.textContent = entry.text;

    this.diaryToastListEl.appendChild(li);
    while (this.diaryToastListEl.children.length > MAX_TOAST_ENTRIES) {
      this.diaryToastListEl.firstElementChild?.remove();
    }

    const fadeTimer = setTimeout(() => {
      this.toastTimers.delete(fadeTimer);
      li.classList.add('is-fading');
      const removeTimer = setTimeout(() => {
        this.toastTimers.delete(removeTimer);
        li.remove();
      }, TOAST_FADE_MS);
      this.toastTimers.add(removeTimer);
    }, TOAST_LIFETIME_MS);
    this.toastTimers.add(fadeTimer);
  }

  private renderFullLog(): void {
    const frag = document.createDocumentFragment();
    for (const entry of this.narrativeEntries) {
      const li = document.createElement('li');
      li.className = `hud-log-entry sev-${entry.severity}`;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'hud-log-time';
      timeSpan.textContent = `[${entry.timestamp}]`;

      const textSpan = document.createElement('span');
      textSpan.textContent = entry.text;

      li.append(timeSpan, textSpan);
      frag.appendChild(li);
    }
    this.logListEl.replaceChildren(frag);
    this.logListEl.scrollTop = this.logListEl.scrollHeight;
  }

  private setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerEl.classList.toggle('is-hidden', !open);
    if (open) {
      this.actTitleCard.hide();
      this.setHelpOpen(false);
      this.setLogOpen(false);
    }
  }

  private setHelpOpen(open: boolean): void {
    this.helpOpen = open;
    this.helpModalEl.classList.toggle('is-hidden', !open);
    if (open) {
      this.actTitleCard.hide();
      this.setDrawerOpen(false);
      this.setLogOpen(false);
      this.hideTabHint();
    }
  }

  private setLogOpen(open: boolean): void {
    this.logOpen = open;
    this.logModalEl.classList.toggle('is-hidden', !open);
    if (open) {
      this.actTitleCard.hide();
      this.setDrawerOpen(false);
      this.setHelpOpen(false);
      this.renderFullLog();
    }
  }

  private scheduleTabHintFade(): void {
    this.tabHintEl.classList.remove('is-faded');
    if (this.tabHintTimer !== null) {
      clearTimeout(this.tabHintTimer);
    }
    this.tabHintTimer = setTimeout(() => {
      this.tabHintTimer = null;
      this.tabHintEl.classList.add('is-faded');
    }, TAB_HINT_LIFETIME_MS);
  }

  private hideTabHint(): void {
    if (this.tabHintTimer !== null) {
      clearTimeout(this.tabHintTimer);
      this.tabHintTimer = null;
    }
    this.tabHintEl.classList.add('is-faded');
  }

  private setPrompt(prompt: InteractablePrompt | null): void {
    if (!prompt) {
      this.promptChipEl.classList.add('is-hidden');
      return;
    }
    this.promptChipEl.classList.remove('is-hidden');
    this.promptKeyEl.textContent = prompt.keyHint;
    const cleanLabel = prompt.label.replace(/^\[[^\]]+\]\s*/, '');
    this.promptTextEl.textContent = cleanLabel;
    this.promptSecondaryEl.textContent = prompt.secondaryHint ?? '';
    this.promptSecondaryEl.style.display = prompt.secondaryHint ? 'inline' : 'none';
  }

  private handleToggleAudio(): void {
    if (this.options.onToggleMute) {
      this.setAudioMuted(this.options.onToggleMute());
      return;
    }
    if (this.options.audio) {
      this.setAudioMuted(this.options.audio.toggleMute());
      return;
    }
    this.setAudioMuted(!this.audioMuted);
  }

  private cycleEquippedTool(): void {
    const current = this.latestState?.survival.equippedTool ?? 'stake_hammer';
    const idx = TOOL_ORDER.indexOf(current);
    const next = TOOL_ORDER[(idx + 1) % TOOL_ORDER.length];
    this.bus.emit('ui:toolSelected', { tool: next });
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
        this.narrativeLogSeq++;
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
      this.bus.on('ui:toggleMicroscopeModal', (payload) => {
        const next = payload.open ?? !this.microscopeModal.isOpen();
        if (next) {
          this.openMicroscope(this.latestState);
        } else {
          this.closeMicroscope();
        }
      }),
      this.bus.on('ui:startRequested', () => {
        this.scheduleTabHintFade();
        const act = this.latestState?.phase2Hooks.currentAct ?? 1;
        if (this.lastShownAct !== act) {
          this.showActCard(act);
        }
      }),
      this.bus.on('campaign:actChanged', (payload) => {
        this.lastShownAct = payload.act;
        this.actTitleCard.show(payload.act, {
          title: payload.title,
          subtitle: payload.subtitle
        });
        this.pushBeatFallback(`${payload.title} — ${payload.subtitle}`, 'info');
      }),
      this.bus.on('campaign:sunDiscovered', () => {
        this.pushBeatFallback(
          'Cripta de Virgínia: a luz solar direta destrói os vampiros instantaneamente. Agora você pode arrastar corpos em coma [F] para o sol.',
          'info'
        );
      }),
      this.bus.on('dog:stateChanged', (payload) => {
        const beats: Record<string, { text: string; sev: NarrativeSeverity }> = {
          WARY: {
            text: 'Um cão vira-lata fareja a calçada da Rua Cimarron sob o sol. Deixe comida ou leite na varanda sem assustá-lo.',
            sev: 'info'
          },
          TRUSTING: {
            text: 'O cachorro finalmente aceita sua mão e entra na casa. Pela primeira vez em meses, você não está sozinho.',
            sev: 'info'
          },
          SICK: {
            text: 'O cachorro está fraco e febril... até ele contraiu o bacilo. A esperança vacila na Rua Cimarron.',
            sev: 'warning'
          },
          GONE: {
            text: 'O silêncio voltou à casa na Rua Cimarron. O cão não resistiu à infecção.',
            sev: 'danger'
          }
        };
        const beat = beats[payload.state];
        if (beat) {
          this.pushBeatFallback(beat.text, beat.sev);
        }
      }),
      this.bus.on('ruth:stateChanged', (payload) => {
        const beats: Record<string, { text: string; sev: NarrativeSeverity }> = {
          MET: {
            text: 'Uma mulher caminha à luz do dia na Rua Cimarron. Ela se chama Ruth — e parece assustada com você.',
            sev: 'info'
          },
          IN_HOUSE: {
            text: 'Ruth entrou na casa. Há algo estranho nela; o alho pode revelar a verdade.',
            sev: 'warning'
          },
          REVEALED: {
            text: 'A carta de Ruth revela a verdade: os vivos infectados controlam o bacilo com pílulas. Para eles, o caçador diurno é você.',
            sev: 'danger'
          },
          GONE: {
            text: 'Ruth partiu antes da chegada da nova sociedade. Os faróis cercam a Rua Cimarron.',
            sev: 'danger'
          }
        };
        const beat = beats[payload.state];
        if (beat) {
          this.pushBeatFallback(beat.text, beat.sev);
        }
      }),
      this.bus.on('campaign:ending', (payload) => {
        this.closeAllModals();
        this.actTitleCard.hide();
        this.endingScreen.show({
          day: payload.day,
          kind: payload.kind,
          title: payload.title,
          epilogue: payload.epilogue,
          bacillusDiscovered:
            this.latestState?.phase2Hooks.research.bacillusDiscovered ?? false,
          dogEncountered:
            this.latestState?.phase2Hooks.dogEncountered ?? false,
          ruthMet: (this.latestState?.phase2Hooks.ruth.state ?? 'ABSENT') !== 'ABSENT'
        });
      }),
      this.bus.on('time:dayStarted', (payload) => {
        if (payload.day === 1) {
          this.narrativeEntries = [];
          this.diaryToastListEl.replaceChildren();
          if (this.logOpen) {
            this.renderFullLog();
          }
        }
      })
    );
  }

  private bindDOMEvents(): void {
    this.addDomListener(this.watchStripEl, 'click', () => {
      this.bus.emit('ui:windWatchRequested', {});
    });

    this.addDomListener(this.audioDotBtnEl, 'click', () => {
      this.handleToggleAudio();
    });

    this.addDomListener(this.equippedPillEl, 'click', () => {
      this.cycleEquippedTool();
    });

    this.addDomListener(this.helpCloseBtnEl, 'click', () => {
      this.setHelpOpen(false);
    });

    this.addDomListener(this.logCloseBtnEl, 'click', () => {
      this.setLogOpen(false);
    });

    this.addDomListener(this.drawerCloseBtnEl, 'click', () => {
      this.setDrawerOpen(false);
    });

    (Object.keys(this.helpToolBtns) as EquippedTool[]).forEach((tool) => {
      this.addDomListener(this.helpToolBtns[tool], 'click', () => {
        this.bus.emit('ui:toolSelected', { tool });
      });
    });

    const quickMap: Array<{
      key: 'whiskey' | 'canned_food' | 'water_bottle' | 'bandage';
      btn: HTMLButtonElement;
    }> = [
      { key: 'whiskey', btn: this.helpQuickCounts.whiskey.closest('button')! },
      { key: 'canned_food', btn: this.helpQuickCounts.canned_food.closest('button')! },
      { key: 'water_bottle', btn: this.helpQuickCounts.water_bottle.closest('button')! },
      { key: 'bandage', btn: this.helpQuickCounts.bandage.closest('button')! }
    ];

    for (const item of quickMap) {
      this.addDomListener(item.btn, 'click', () => {
        this.bus.emit('ui:consumeRequested', { itemId: item.key });
      });
    }

    this.addDomListener(this.helpAudioBtnEl, 'click', () => {
      this.handleToggleAudio();
    });

    this.addDomListener(this.helpWindBtnEl, 'click', () => {
      this.bus.emit('ui:windWatchRequested', {});
    });

    this.addDomListener(this.helpDrawerBtnEl, 'click', () => {
      this.setDrawerOpen(true);
    });

    this.addDomListener(this.helpLogBtnEl, 'click', () => {
      this.setLogOpen(true);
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
      this.triggerRestart();
    });

    this.addDomListener(window, 'keydown', (ev: KeyboardEvent) => {
      if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const state = this.latestState;
      if (!state || !state.started || !state.survival.alive || state.phase2Hooks.ending.reached) {
        return;
      }

      // Microscope modal owns keyboard when open
      if (this.microscopeModal.isOpen()) {
        return;
      }

      if (ev.key === 'Tab') {
        ev.preventDefault();
        this.setHelpOpen(!this.helpOpen);
        return;
      }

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
        case '4':
          this.bus.emit('ui:toolSelected', { tool: 'syringe' });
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
        case 'l':
          this.setLogOpen(!this.logOpen);
          break;
        case 'escape':
          if (this.helpOpen) {
            this.setHelpOpen(false);
          } else if (this.logOpen) {
            this.setLogOpen(false);
          } else if (this.drawerOpen) {
            this.setDrawerOpen(false);
          }
          break;
      }
    });
  }

  private triggerRestart(): void {
    this.narrativeEntries = [];
    this.diaryToastListEl.replaceChildren();
    this.lastShownAct = null;
    this.closeAllModals();
    this.actTitleCard.hide();
    this.endingScreen.hide();
    this.bus.emit('ui:restartRequested', {});
  }

  private buildDOM(): void {
    this.root.replaceChildren();

    this.shellEl = document.createElement('div');
    this.shellEl.className = 'hud-shell is-inactive';

    // 1. Top-Left: Compact Wristwatch + Tiny Weather Glyph + Thin Daylight Sliver
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-topleft';

    this.watchStripEl = document.createElement('button');
    this.watchStripEl.type = 'button';
    this.watchStripEl.className = 'hud-watch-strip';
    this.watchStripEl.title = '[R] Dar corda no relógio de pulso';

    const tickDot = document.createElement('span');
    tickDot.className = 'hud-watch-tick';

    this.watchTimeEl = document.createElement('span');
    this.watchTimeEl.className = 'hud-watch-time';
    this.watchTimeEl.textContent = '05:30';

    const sep = document.createElement('span');
    sep.className = 'hud-watch-sep';

    this.dayShortEl = document.createElement('span');
    this.dayShortEl.className = 'hud-day-short';
    this.dayShortEl.textContent = 'D1';

    this.weatherGlyphEl = document.createElement('span');
    this.weatherGlyphEl.className = 'hud-weather-glyph';
    this.weatherGlyphEl.textContent = '☀';
    this.weatherGlyphEl.title = 'Céu Limpo';

    this.watchStripEl.append(
      tickDot,
      this.watchTimeEl,
      sep,
      this.dayShortEl,
      this.weatherGlyphEl
    );

    this.sunSliverEl = document.createElement('div');
    this.sunSliverEl.className = 'hud-sun-sliver';
    this.sunSliverFillEl = document.createElement('div');
    this.sunSliverFillEl.className = 'hud-sun-sliver-fill';
    this.sunSliverEl.appendChild(this.sunSliverFillEl);

    this.locationTagEl = document.createElement('div');
    this.locationTagEl.className = 'hud-location-tag';
    this.locationTagEl.textContent = 'Ato 1 · Rua Cimarron';

    this.alertPipsEl = document.createElement('div');
    this.alertPipsEl.className = 'hud-alert-pips';

    topLeft.append(
      this.watchStripEl,
      this.sunSliverEl,
      this.locationTagEl,
      this.alertPipsEl
    );

    // 2. Top-Right: Thin Adaptive Stat Bars
    const topRight = document.createElement('div');
    topRight.className = 'hud-topright';

    this.vitalsClusterEl = document.createElement('div');
    this.vitalsClusterEl.className = 'hud-vitals-cluster';

    const vitalDefs: Array<{ key: VitalKey; code: string; title: string }> = [
      { key: 'hp', code: 'HP', title: 'Saúde' },
      { key: 'sanity', code: 'SAN', title: 'Sanidade' },
      { key: 'hunger', code: 'FOM', title: 'Fome' },
      { key: 'thirst', code: 'SED', title: 'Sede' },
      { key: 'stamina', code: 'ENG', title: 'Energia' }
    ];

    this.vitalRows = {} as Record<VitalKey, HTMLDivElement>;
    this.vitalFills = {} as Record<VitalKey, HTMLDivElement>;

    for (const def of vitalDefs) {
      const row = document.createElement('div');
      row.className = 'hud-vital-row';
      row.title = def.title;

      const code = document.createElement('span');
      code.className = 'hud-vital-code';
      code.textContent = def.code;

      const track = document.createElement('div');
      track.className = 'hud-vital-track';
      const fill = document.createElement('div');
      fill.className = `hud-vital-fill bar-${def.key}`;
      track.appendChild(fill);

      row.append(code, track);
      this.vitalRows[def.key] = row;
      this.vitalFills[def.key] = fill;
      this.vitalsClusterEl.appendChild(row);
    }

    this.audioDotBtnEl = document.createElement('button');
    this.audioDotBtnEl.type = 'button';
    this.audioDotBtnEl.className = 'hud-audio-dot';
    this.audioDotBtnEl.textContent = 'SOM [M]';

    topRight.append(this.vitalsClusterEl, this.audioDotBtnEl);

    // 3. Bottom-Left: Minimal 1-2 line fading Diário
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'hud-bottomleft';
    this.diaryToastListEl = document.createElement('ul');
    this.diaryToastListEl.className = 'hud-diary-toast-list';
    bottomLeft.appendChild(this.diaryToastListEl);

    // 4. Bottom-Center: Small Contextual Key Chip Only
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'hud-bottomcenter';
    this.promptChipEl = document.createElement('div');
    this.promptChipEl.className = 'hud-prompt-chip is-hidden';
    this.promptKeyEl = document.createElement('span');
    this.promptKeyEl.className = 'hud-prompt-key';
    this.promptTextEl = document.createElement('span');
    this.promptSecondaryEl = document.createElement('span');
    this.promptSecondaryEl.className = 'hud-prompt-secondary';
    this.promptChipEl.append(this.promptKeyEl, this.promptTextEl, this.promptSecondaryEl);
    bottomCenter.appendChild(this.promptChipEl);

    // 5. Bottom-Right: Equipped Tool + Ammo Only + Fading Tab Hint
    const bottomRight = document.createElement('div');
    bottomRight.className = 'hud-bottomright';

    this.equippedPillEl = document.createElement('button');
    this.equippedPillEl.type = 'button';
    this.equippedPillEl.className = 'hud-equipped-pill';
    this.equippedPillEl.title = 'Clique ou pressione 1-4 para trocar ferramenta';

    this.equippedNameEl = document.createElement('span');
    this.equippedNameEl.className = 'hud-equipped-name';
    this.equippedNameEl.textContent = 'Estaca';

    this.equippedCountEl = document.createElement('span');
    this.equippedCountEl.className = 'hud-equipped-count';
    this.equippedCountEl.textContent = '3 est.';

    this.equippedPillEl.append(this.equippedNameEl, this.equippedCountEl);

    this.tabHintEl = document.createElement('div');
    this.tabHintEl.className = 'hud-tab-hint';
    this.tabHintEl.textContent = 'Tab · controles';

    bottomRight.append(this.equippedPillEl, this.tabHintEl);

    this.shellEl.append(topLeft, topRight, bottomLeft, bottomCenter, bottomRight);

    // 6. Tab Help & Consumables Overlay
    this.buildHelpModal();

    // 7. Full Diário Log Modal ([L])
    this.buildLogModal();

    // 8. Crafting & Inventory Drawer ([C])
    this.buildDrawerModal();

    // 9. Title Screen Overlay
    this.buildTitleOverlay();

    // 10. Game Over Overlay
    this.buildGameOverOverlay();

    this.root.append(
      this.shellEl,
      this.helpModalEl,
      this.logModalEl,
      this.drawerEl,
      this.titleOverlayEl,
      this.gameOverOverlayEl
    );

    // 11. Act Title Cards, Microscope Modal, Ending Screen
    this.actTitleCard = new ActTitleCard(this.root);
    this.microscopeModal = new MicroscopeModal(this.root, this.bus, {
      onClickFeedback: () => this.options.audio?.playMicroscopeClick?.(),
      onSuccessFeedback: () => this.options.audio?.playMicroscopeSuccess?.(),
      onAnalyze: this.options.onMicroscopeAnalyze
    });
    this.endingScreen = new EndingScreen(this.root, () => {
      this.triggerRestart();
    });
  }

  private buildHelpModal(): void {
    this.helpModalEl = document.createElement('div');
    this.helpModalEl.className = 'hud-modal-panel is-hidden';
    this.helpModalEl.setAttribute('role', 'dialog');
    this.helpModalEl.setAttribute('aria-label', 'Controles e Suprimentos');

    const header = document.createElement('div');
    header.className = 'hud-modal-header';
    const title = document.createElement('span');
    title.className = 'hud-modal-title';
    title.textContent = 'CONTROLES & SUPRIMENTOS';
    this.helpCloseBtnEl = document.createElement('button');
    this.helpCloseBtnEl.type = 'button';
    this.helpCloseBtnEl.className = 'hud-btn';
    this.helpCloseBtnEl.textContent = '[Tab] Fechar';
    header.append(title, this.helpCloseBtnEl);

    const grid = document.createElement('div');
    grid.className = 'hud-help-grid';

    // Left: Full controls list
    const leftCol = document.createElement('div');
    const ctrlTitle = document.createElement('h3');
    ctrlTitle.className = 'hud-section-title';
    ctrlTitle.textContent = 'Comandos';
    const ctrlList = document.createElement('div');
    ctrlList.className = 'hud-controls-list';

    const controlRows: Array<[string, string]> = [
      ['WASD / Setas', 'Mover (Shift correr)'],
      ['E', 'Interagir / Trancar porta'],
      ['G', 'Pendurar alho na janela'],
      ['F', 'Arrastar corpo ao sol'],
      ['Espaço / Clique', 'Atacar / Usar ferramenta'],
      ['1 / 2 / 3 / 4', 'Estaca, Pistola, Martelo, Seringa'],
      ['Q / H / J / K', 'Uísque, Comida, Água, Bandagem'],
      ['R', 'Dar corda no relógio'],
      ['C / L', 'Bancada / Diário completo'],
      ['M / Tab', 'Áudio / Este painel']
    ];
    for (const [k, desc] of controlRows) {
      const row = document.createElement('div');
      row.className = 'hud-control-row';
      const keySpan = document.createElement('span');
      keySpan.className = 'hud-control-key';
      keySpan.textContent = k;
      const descSpan = document.createElement('span');
      descSpan.className = 'hud-control-desc';
      descSpan.textContent = desc;
      row.append(keySpan, descSpan);
      ctrlList.appendChild(row);
    }
    leftCol.append(ctrlTitle, ctrlList);

    // Right: Tools, Consumables, Utilities
    const rightCol = document.createElement('div');

    const toolsTitle = document.createElement('h3');
    toolsTitle.className = 'hud-section-title';
    toolsTitle.textContent = 'Equipar Ferramenta';
    const toolRow = document.createElement('div');
    toolRow.className = 'hud-tool-row';

    this.helpToolBtns = {
      stake_hammer: this.createToolQuickBtn('[1]', 'Estaca'),
      pistol: this.createToolQuickBtn('[2]', 'Pistola'),
      repair_hammer: this.createToolQuickBtn('[3]', 'Reparo'),
      syringe: this.createToolQuickBtn('[4]', 'Seringa')
    };
    toolRow.append(
      this.helpToolBtns.stake_hammer,
      this.helpToolBtns.pistol,
      this.helpToolBtns.repair_hammer,
      this.helpToolBtns.syringe
    );

    const consTitle = document.createElement('h3');
    consTitle.className = 'hud-section-title';
    consTitle.textContent = 'Consumíveis Rápidos';
    const quickList = document.createElement('div');
    quickList.className = 'hud-quick-actions';

    const whiskeyQ = this.createQuickConsumableBtn('[Q]', 'Uísque (+Sanidade)', 'x2');
    const foodQ = this.createQuickConsumableBtn('[H]', 'Enlatado (+Fome)', 'x3');
    const waterQ = this.createQuickConsumableBtn('[J]', 'Água (+Sede)', 'x4');
    const bandQ = this.createQuickConsumableBtn('[K]', 'Bandagem (+Saúde)', 'x2');

    this.helpQuickCounts = {
      whiskey: whiskeyQ.qty,
      canned_food: foodQ.qty,
      water_bottle: waterQ.qty,
      bandage: bandQ.qty
    };
    quickList.append(whiskeyQ.btn, foodQ.btn, waterQ.btn, bandQ.btn);

    const utilRow = document.createElement('div');
    utilRow.className = 'hud-utility-row';

    this.helpWindBtnEl = document.createElement('button');
    this.helpWindBtnEl.type = 'button';
    this.helpWindBtnEl.className = 'hud-btn';
    this.helpWindBtnEl.textContent = '[R] Corda';

    this.helpDrawerBtnEl = document.createElement('button');
    this.helpDrawerBtnEl.type = 'button';
    this.helpDrawerBtnEl.className = 'hud-btn';
    this.helpDrawerBtnEl.textContent = '[C] Bancada';

    this.helpLogBtnEl = document.createElement('button');
    this.helpLogBtnEl.type = 'button';
    this.helpLogBtnEl.className = 'hud-btn';
    this.helpLogBtnEl.textContent = '[L] Diário';

    this.helpAudioBtnEl = document.createElement('button');
    this.helpAudioBtnEl.type = 'button';
    this.helpAudioBtnEl.className = 'hud-btn';
    this.helpAudioBtnEl.style.gridColumn = '1 / -1';
    const audioLbl = document.createElement('span');
    audioLbl.textContent = '[M] Áudio: ';
    this.helpAudioStatusEl = document.createElement('strong');
    this.helpAudioStatusEl.textContent = 'ON';
    this.helpAudioBtnEl.append(audioLbl, this.helpAudioStatusEl);

    utilRow.append(this.helpWindBtnEl, this.helpDrawerBtnEl, this.helpLogBtnEl, this.helpAudioBtnEl);
    rightCol.append(toolsTitle, toolRow, consTitle, quickList, utilRow);

    grid.append(leftCol, rightCol);
    this.helpModalEl.append(header, grid);
  }

  private buildLogModal(): void {
    this.logModalEl = document.createElement('div');
    this.logModalEl.className = 'hud-modal-panel hud-log-modal is-hidden';
    this.logModalEl.setAttribute('role', 'dialog');
    this.logModalEl.setAttribute('aria-label', 'Diário de Robert Neville');

    const header = document.createElement('div');
    header.className = 'hud-modal-header';
    const title = document.createElement('span');
    title.className = 'hud-modal-title';
    title.textContent = 'DIÁRIO — RUA CIMARRON, 1976';
    this.logCloseBtnEl = document.createElement('button');
    this.logCloseBtnEl.type = 'button';
    this.logCloseBtnEl.className = 'hud-btn';
    this.logCloseBtnEl.textContent = '[L] Fechar';
    header.append(title, this.logCloseBtnEl);

    this.logListEl = document.createElement('ul');
    this.logListEl.className = 'hud-log-list';
    this.logModalEl.append(header, this.logListEl);
  }

  private buildDrawerModal(): void {
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'hud-modal-panel is-hidden';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Bancada e Inventário');

    const drawerHeader = document.createElement('div');
    drawerHeader.className = 'hud-modal-header';
    const drawerTitle = document.createElement('span');
    drawerTitle.className = 'hud-modal-title';
    drawerTitle.textContent = 'BANCADA & INVENTÁRIO';
    this.drawerCloseBtnEl = document.createElement('button');
    this.drawerCloseBtnEl.type = 'button';
    this.drawerCloseBtnEl.className = 'hud-btn';
    this.drawerCloseBtnEl.textContent = '[C] Fechar';
    drawerHeader.append(drawerTitle, this.drawerCloseBtnEl);

    const drawerGrid = document.createElement('div');
    drawerGrid.className = 'hud-drawer-grid';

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

    const defensesWrap = document.createElement('div');
    defensesWrap.className = 'hud-window-section';
    const defHeading = document.createElement('h3');
    defHeading.className = 'hud-section-title';
    defHeading.textContent = 'Defesas da Casa — Portas & 6 Janelas ([E] Reparar | [G] Alho)';
    this.doorsSummaryEl = document.createElement('div');
    this.doorsSummaryEl.className = 'hud-doors-bar';
    this.windowListEl = document.createElement('div');
    this.windowListEl.className = 'hud-window-grid';
    defensesWrap.append(defHeading, this.doorsSummaryEl, this.windowListEl);

    this.drawerEl.append(drawerHeader, drawerGrid, defensesWrap);
  }

  private buildTitleOverlay(): void {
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
      'Você é Robert Neville, o último homem vivo em Los Angeles. De dia, explore a cidade de jipe, cace vampiros em coma e investigue o bacilo. À noite, tranque as portas, mantenha o alho e resista ao cerco de Ben Cortman.';

    const controlsGrid = document.createElement('div');
    controlsGrid.className = 'hud-controls-grid';
    const controls: Array<[string, string]> = [
      ['WASD / Setas', 'Mover Robert Neville'],
      ['E / G', 'Interagir / Pendurar Alho'],
      ['F', 'Arrastar corpo para o sol'],
      ['Espaço / Clique', 'Atacar ou coletar sangue'],
      ['1 / 2 / 3 / 4', 'Estaca, Pistola, Reparo, Seringa'],
      ['Q / H / J / K', 'Uísque, Comida, Água, Bandagem'],
      ['Tab / L', 'Controles & Consumíveis / Diário'],
      ['C / R / M', 'Bancada / Corda relógio / Áudio']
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
  }

  private buildGameOverOverlay(): void {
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
  }

  private createToolQuickBtn(keyText: string, labelText: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-btn hud-tool-btn';
    const k = document.createElement('span');
    k.className = 'hud-quick-key';
    k.textContent = keyText;
    const lbl = document.createElement('span');
    lbl.textContent = labelText;
    btn.append(k, lbl);
    return btn;
  }

  private createQuickConsumableBtn(
    keyText: string,
    labelText: string,
    qtyText: string
  ): { btn: HTMLButtonElement; qty: HTMLSpanElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-btn hud-quick-btn';

    const meta = document.createElement('span');
    meta.className = 'hud-quick-meta';
    const key = document.createElement('span');
    key.className = 'hud-quick-key';
    key.textContent = keyText;
    const lbl = document.createElement('span');
    lbl.textContent = labelText;
    meta.append(key, lbl);

    const qty = document.createElement('span');
    qty.className = 'hud-quick-qty';
    qty.textContent = qtyText;

    btn.append(meta, qty);
    return { btn, qty };
  }
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, v));
}
