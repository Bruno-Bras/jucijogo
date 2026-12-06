import type {
  GameState,
  InventoryState,
  Rect,
  Vec2,
  VampireEntityState,
  WindowDefense,
  WindowId
} from './types';

export const TILE_SIZE = 16;
export const MAP_COLS = 48;
export const MAP_ROWS = 32;
export const MAP_WIDTH = MAP_COLS * TILE_SIZE; // 768
export const MAP_HEIGHT = MAP_ROWS * TILE_SIZE; // 512

// Time & Cycle (1 game day = 10 real minutes = 600 real seconds -> 1440 / 600 = 2.4 game min / real sec)
export const GAME_MINUTES_PER_REAL_SECOND = 2.4;
export const MINUTES_PER_DAY = 1440;
export const DAWN_MINUTE = 330; // 05:30
export const DAY_MINUTE = 390; // 06:30
export const DUSK_MINUTE = 1020; // 17:00
export const NIGHT_MINUTE = 1100; // 18:20
export const WATCH_MAX_MINUTES = 1440; // 24h wind cycle
export const HANGOVER_WAKE_MINUTE = 600; // 10:00

// House Defense & Garlic
export const GARLIC_MAX_DAYS = 3;
export const WINDOW_MAX_HEALTH = 100;
export const DOOR_MAX_HEALTH = 120;
export const GENERATOR_MAX_FUEL = 100;
export const GENERATOR_MAX_HEALTH = 100;
export const GENERATOR_FUEL_PER_GAME_HOUR = 2.6;
export const FREEZER_SPOIL_HOURS = 24;
export const GREENHOUSE_MAX_PLANTS = 4;

// Survival & Sanity
export const MAX_STAT = 100;
export const WHISKEY_SANITY_BOOST = 35;
export const HANGOVER_DOSE_THRESHOLD = 2;
export const HANGOVER_ACCURACY_MULT = 0.65;
export const HANGOVER_SPEED_MULT = 0.72;
export const SOUNDPROOFING_SANITY_REDUCTION = 0.75; // 75% mitigation

// Combat & AI
export const UNDEAD_BULLET_STUN_SECONDS = 3.0;
export const SUNLIGHT_BURN_DURATION_SECONDS = 1.6;
export const PISTOL_BASE_DAMAGE = 38;
export const MELEE_BASE_DAMAGE = 22;
export const PISTOL_RANGE_PX = 180;
export const STAKE_RANGE_PX = 34;

// World Layout Regions (pixels)
export const NEVILLE_HOUSE_RECT: Rect = {
  x: 15 * TILE_SIZE, // 240
  y: 6 * TILE_SIZE,  // 96
  width: 14 * TILE_SIZE, // 224 (cols 15..28)
  height: 10 * TILE_SIZE // 160 (rows 6..15)
};

export const NEVILLE_GARAGE_RECT: Rect = {
  x: 29 * TILE_SIZE, // 464
  y: 8 * TILE_SIZE,  // 128
  width: 5 * TILE_SIZE,  // 80 (cols 29..33)
  height: 8 * TILE_SIZE  // 128 (rows 8..15)
};

export const NEVILLE_GREENHOUSE_RECT: Rect = {
  x: 17 * TILE_SIZE, // 272
  y: 2 * TILE_SIZE,  // 32
  width: 10 * TILE_SIZE, // 160
  height: 4 * TILE_SIZE  // 64
};

export const WEST_NEIGHBOR_DARK_RECT: Rect = {
  x: 3 * TILE_SIZE,  // 48
  y: 7 * TILE_SIZE,  // 112
  width: 8 * TILE_SIZE,  // 128
  height: 8 * TILE_SIZE  // 128
};

export const EAST_NEIGHBOR_DARK_RECT: Rect = {
  x: 37 * TILE_SIZE, // 592
  y: 7 * TILE_SIZE,  // 112
  width: 8 * TILE_SIZE,  // 128
  height: 8 * TILE_SIZE  // 128
};

/** Zones shielded from direct sunlight during the day. */
export const DARK_INDOOR_ZONES: Rect[] = [
  NEVILLE_HOUSE_RECT,
  NEVILLE_GARAGE_RECT,
  WEST_NEIGHBOR_DARK_RECT,
  EAST_NEIGHBOR_DARK_RECT
];

export const FRONT_DOOR_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 15.5 * TILE_SIZE };
export const GENERATOR_POS: Vec2 = { x: 31.5 * TILE_SIZE, y: 10.5 * TILE_SIZE };
export const GARAGE_DOOR_POS: Vec2 = { x: 31.5 * TILE_SIZE, y: 15.5 * TILE_SIZE };
export const SIDEWALK_CORPSE_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 17.5 * TILE_SIZE };
export const PLAYER_SPAWN_POS: Vec2 = { x: 18 * TILE_SIZE, y: 8.5 * TILE_SIZE };

export const BEN_PATROL_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 20.5 * TILE_SIZE };

export const BEN_CORTMAN_TAUNTS: readonly string[] = [
  'Sai de casa, Neville!',
  'Venha aqui fora, Robert... está com medo?',
  'Nós somos a noite na Rua Cimarron! Sai de casa, Neville!',
  'Você não pode ficar trancado atrás desse alho para sempre!',
  'O uísque não vai calar o que está lá fora, Neville!'
];

export const SAVE_STORAGE_KEY = 'eu_sou_a_lenda_save_v1';

export function formatClock(minutes: number): string {
  const normalized = ((Math.floor(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = Math.floor(normalized / 60)
    .toString()
    .padStart(2, '0');
  const mm = (normalized % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function createInitialInventory(): InventoryState {
  return {
    garlic_bulb: 2,
    garlic_necklace: 1,
    wood_plank: 4,
    stake: 3,
    pistol_ammo: 12,
    gasoline_can: 2,
    canned_food: 3,
    frozen_steak: 2,
    water_bottle: 4,
    whiskey: 2,
    bandage: 2,
    cloth_foam: 1
  };
}

export function createInitialWindows(): Record<WindowId, WindowDefense> {
  return {
    'win-front-1': {
      id: 'win-front-1',
      label: 'Janela Frontal Oeste',
      woodHealth: 95,
      garlicFreshnessDays: 2,
      breached: false,
      worldPos: { x: 17.5 * TILE_SIZE, y: 15.5 * TILE_SIZE }
    },
    'win-front-2': {
      id: 'win-front-2',
      label: 'Janela Frontal Leste',
      woodHealth: 90,
      garlicFreshnessDays: 1,
      breached: false,
      worldPos: { x: 25.5 * TILE_SIZE, y: 15.5 * TILE_SIZE }
    },
    'win-west-1': {
      id: 'win-west-1',
      label: 'Janela Lateral Oeste (Quarto)',
      woodHealth: 85,
      garlicFreshnessDays: 2,
      breached: false,
      worldPos: { x: 15 * TILE_SIZE, y: 8.5 * TILE_SIZE }
    },
    'win-west-2': {
      id: 'win-west-2',
      label: 'Janela Lateral Oeste (Sala)',
      woodHealth: 85,
      garlicFreshnessDays: 1,
      breached: false,
      worldPos: { x: 15 * TILE_SIZE, y: 13.5 * TILE_SIZE }
    },
    'win-east-1': {
      id: 'win-east-1',
      label: 'Janela da Cozinha',
      woodHealth: 90,
      garlicFreshnessDays: 2,
      breached: false,
      worldPos: { x: 28.8 * TILE_SIZE, y: 7.5 * TILE_SIZE }
    },
    'win-back-1': {
      id: 'win-back-1',
      label: 'Janela dos Fundos',
      woodHealth: 95,
      garlicFreshnessDays: 3,
      breached: false,
      worldPos: { x: 23.5 * TILE_SIZE, y: 6 * TILE_SIZE }
    }
  };
}

export function createInitialVampires(): VampireEntityState[] {
  return [
    {
      id: 'vamp-coma-west-1',
      name: 'Vampiro em Coma (Casa Oeste)',
      type: 'UNDEAD',
      state: 'COMA_DAY',
      pos: { x: 6.5 * TILE_SIZE, y: 10.5 * TILE_SIZE },
      homePos: { x: 6.5 * TILE_SIZE, y: 10.5 * TILE_SIZE },
      hp: 100,
      maxHp: 100,
      speed: 44,
      targetWindowId: null,
      stunTimer: 0,
      actionCooldown: 0,
      tauntCooldown: 0,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    },
    {
      id: 'vamp-coma-west-2',
      name: 'Infectado Adormecido (Casa Oeste)',
      type: 'LIVING_INFECTED',
      state: 'COMA_DAY',
      pos: { x: 8.5 * TILE_SIZE, y: 12.5 * TILE_SIZE },
      homePos: { x: 8.5 * TILE_SIZE, y: 12.5 * TILE_SIZE },
      hp: 65,
      maxHp: 65,
      speed: 54,
      targetWindowId: null,
      stunTimer: 0,
      actionCooldown: 0,
      tauntCooldown: 0,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    },
    {
      id: 'vamp-coma-east-1',
      name: 'Morto-Vivo em Coma (Casa Leste)',
      type: 'UNDEAD',
      state: 'COMA_DAY',
      pos: { x: 40.5 * TILE_SIZE, y: 10.5 * TILE_SIZE },
      homePos: { x: 40.5 * TILE_SIZE, y: 10.5 * TILE_SIZE },
      hp: 100,
      maxHp: 100,
      speed: 44,
      targetWindowId: null,
      stunTimer: 0,
      actionCooldown: 0,
      tauntCooldown: 0,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    },
    {
      id: 'vamp-coma-east-2',
      name: 'Infectada Adormecida (Casa Leste)',
      type: 'LIVING_INFECTED',
      state: 'COMA_DAY',
      pos: { x: 42.5 * TILE_SIZE, y: 12.5 * TILE_SIZE },
      homePos: { x: 42.5 * TILE_SIZE, y: 12.5 * TILE_SIZE },
      hp: 60,
      maxHp: 60,
      speed: 52,
      targetWindowId: null,
      stunTimer: 0,
      actionCooldown: 0,
      tauntCooldown: 0,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    },
    {
      id: 'vamp-ben-cortman',
      name: 'Ben Cortman',
      type: 'BEN_CORTMAN',
      state: 'COMA_DAY',
      pos: { x: 43 * TILE_SIZE, y: 27 * TILE_SIZE },
      homePos: { x: 43 * TILE_SIZE, y: 27 * TILE_SIZE },
      hp: 180,
      maxHp: 180,
      speed: 50,
      targetWindowId: 'win-front-1',
      stunTimer: 0,
      actionCooldown: 1.5,
      tauntCooldown: 4,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    }
  ];
}

export function createInitialGameState(): GameState {
  return {
    time: {
      day: 1,
      timeOfDayMinutes: DAWN_MINUTE, // 05:30
      phase: 'DAWN',
      weather: 'CLEAR',
      watchWoundMinutesRemaining: WATCH_MAX_MINUTES,
      watchDisplayMinutes: DAWN_MINUTE,
      watchStopped: false,
      isDaylight: true
    },
    survival: {
      hp: 100,
      hunger: 85,
      thirst: 85,
      stamina: 100,
      sanity: 82,
      whiskeyDosesTonight: 0,
      hangoverActive: false,
      accuracyMultiplier: 1,
      moveSpeedMultiplier: 1,
      isIndoors: true,
      staringPeepholeSeconds: 0,
      equippedTool: 'stake_hammer',
      draggingVampireId: null,
      alive: true,
      gameOverReason: null
    },
    house: {
      windows: createInitialWindows(),
      doorBarred: false,
      doorHealth: DOOR_MAX_HEALTH,
      mirrorIntact: true,
      garageDoorClosed: true,
      generatorRunning: true,
      generatorFuel: 75,
      generatorHealth: 100,
      freezerPowered: true,
      freezerOfflineHours: 0,
      frozenFoodSpoiled: false,
      turntablePlaying: false,
      soundproofingInstalled: false,
      dustShelterBuilt: false,
      garlicPlantsReady: 2,
      corpsesOnSidewalk: 0,
      doorWorldPos: { ...FRONT_DOOR_POS },
      generatorWorldPos: { ...GENERATOR_POS }
    },
    inventory: createInitialInventory(),
    vampires: createInitialVampires(),
    phase2Hooks: {
      microscopeUnlocked: false,
      bacillusDiscovered: false,
      bloodSamplesCollected: 0,
      jeepFuel: 0,
      jeepUnlocked: false,
      dogTrustLevel: 0,
      dogEncountered: false,
      currentAct: 1
    },
    started: false,
    paused: false,
    daySummaryPending: false
  };
}
