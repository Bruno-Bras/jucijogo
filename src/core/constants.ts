import type {
  ActMetadata,
  CampaignAct,
  GameState,
  InventoryState,
  ItemId,
  LocationDefinition,
  LocationId,
  MicroscopeStageConfig,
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
export const BACK_DOOR_MAX_HEALTH = 100;
export const GENERATOR_MAX_FUEL = 100;
export const GENERATOR_MAX_HEALTH = 100;
export const GENERATOR_FUEL_PER_GAME_HOUR = 2.6;
export const FREEZER_SPOIL_HOURS = 24;
export const GREENHOUSE_MAX_PLANTS = 4;

// Jeep & Travel
export const JEEP_MAX_FUEL = 100;
export const JEEP_MAX_CONDITION = 100;
export const JEEP_INITIAL_FUEL = 65;

// Research & Microscope
export const MEDICAL_BOOKS_REQUIRED = 2;
export const MICROSCOPE_TOTAL_STAGES = 3;

export const MICROSCOPE_STAGES: readonly MicroscopeStageConfig[] = [
  {
    stage: 1,
    label: 'Estágio 1 — Preparação e Foco Grosso',
    sampleType: 'undead',
    focusMin: 0.28,
    focusMax: 0.44,
    lightMin: 0.42,
    lightMax: 0.62,
    finding:
      'As hemácias do morto-vivo estão deformadas e aglutinadas. Há estruturas em bastonete sob o diafragma.'
  },
  {
    stage: 2,
    label: 'Estágio 2 — Diafragma e Comparação (Vivo vs. Morto-Vivo)',
    sampleType: 'living',
    focusMin: 0.56,
    focusMax: 0.7,
    lightMin: 0.3,
    lightMax: 0.48,
    finding:
      'O sangue do vivo infectado carrega o mesmo microrganismo, mas em equilíbrio metabólico — eles ainda respiram.'
  },
  {
    stage: 3,
    label: 'Estágio 3 — Isolamento do Bacilo vampiris',
    sampleType: 'undead',
    focusMin: 0.74,
    focusMax: 0.86,
    lightMin: 0.62,
    lightMax: 0.76,
    finding:
      'Descoberta confirmada: bacilo vampiris anaeróbio com flagelos ativos! A luz solar e o oxigênio exposto destroem a colônia.'
  }
];

// Dog & Ruth Campaign Thresholds
export const DOG_TRUST_MAX = 100;
export const DOG_ENTER_HOUSE_TRUST = 70;
export const DOG_SANITY_BONUS_ON_TRUST = 28;
export const DOG_DAYS_BEFORE_SICK = 2;
export const DOG_DAYS_SICK_BEFORE_DEATH = 1;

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
export const SYRINGE_RANGE_PX = 38;
export const MUZZLE_FORWARD_OFFSET_PX = 7;
export const MUZZLE_HAND_Y_OFFSET_PX = -2;

// World Layout Regions (pixels)
export const NEVILLE_HOUSE_RECT: Rect = {
  x: 15 * TILE_SIZE, // 240
  y: 6 * TILE_SIZE, // 96
  width: 14 * TILE_SIZE, // 224 (cols 15..28)
  height: 10 * TILE_SIZE // 160 (rows 6..15)
};

export const NEVILLE_GARAGE_RECT: Rect = {
  x: 29 * TILE_SIZE, // 464
  y: 8 * TILE_SIZE, // 128
  width: 5 * TILE_SIZE, // 80 (cols 29..33)
  height: 8 * TILE_SIZE // 128 (rows 8..15)
};

export const NEVILLE_GREENHOUSE_RECT: Rect = {
  x: 17 * TILE_SIZE, // 272
  y: 2 * TILE_SIZE, // 32
  width: 10 * TILE_SIZE, // 160
  height: 4 * TILE_SIZE // 64
};

export const WEST_NEIGHBOR_DARK_RECT: Rect = {
  x: 3 * TILE_SIZE, // 48
  y: 7 * TILE_SIZE, // 112
  width: 8 * TILE_SIZE, // 128
  height: 8 * TILE_SIZE // 128
};

export const EAST_NEIGHBOR_DARK_RECT: Rect = {
  x: 37 * TILE_SIZE, // 592
  y: 7 * TILE_SIZE, // 112
  width: 8 * TILE_SIZE, // 128
  height: 8 * TILE_SIZE // 128
};

export const BEN_SHELTER_DARK_RECT: Rect = {
  x: 41 * TILE_SIZE, // 656
  y: 26 * TILE_SIZE, // 416
  width: 5 * TILE_SIZE, // 80
  height: 4 * TILE_SIZE // 64
};

/** Zones shielded from direct sunlight during the day. */
export const DARK_INDOOR_ZONES: Rect[] = [
  NEVILLE_HOUSE_RECT,
  NEVILLE_GARAGE_RECT,
  WEST_NEIGHBOR_DARK_RECT,
  EAST_NEIGHBOR_DARK_RECT,
  BEN_SHELTER_DARK_RECT
];

// Canonical Door / Landmark Tile Coordinates
export const FRONT_DOOR_TILE = { col: 21, row: 15 } as const;
export const BACK_DOOR_TILE = { col: 20, row: 6 } as const;
export const GARAGE_DOOR_TILE = { col: 31, row: 15 } as const;

export const FRONT_DOOR_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 15.5 * TILE_SIZE };
export const BACK_DOOR_POS: Vec2 = { x: 20.5 * TILE_SIZE, y: 6.5 * TILE_SIZE };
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

export const ACT_METADATA: Record<CampaignAct, ActMetadata> = {
  1: {
    act: 1,
    title: 'Ato 1 — A Rotina',
    subtitle: 'Janeiro de 1976 · Rua Cimarron',
    objective: 'Sobreviva às noites, mantenha alho, tapumes e gerador, e limpe a calçada no Poço de Fogo.'
  },
  2: {
    act: 2,
    title: 'Ato 2 — A Descoberta do Sol',
    subtitle: 'Cripta de Virgínia',
    objective: 'Visite o Cemitério para descobrir a fraqueza ao sol e teste arrastando um vampiro para a luz.'
  },
  3: {
    act: 3,
    title: 'Ato 3 — A Ciência',
    subtitle: 'Em busca da origem da praga',
    objective: 'Busque livros na Biblioteca, obtenha um microscópio na Sears, colete sangue e isole o bacilo vampiris.'
  },
  4: {
    act: 4,
    title: 'Ato 4 — O Cachorro',
    subtitle: 'Um sinal de vida em Compton',
    objective: 'Deixe comida ou leite na varanda sem assustar o cão vira-lata para conquistar sua confiança.'
  },
  5: {
    act: 5,
    title: 'Ato 5 — Ruth & "Eu Sou a Lenda"',
    subtitle: 'A Nova Sociedade',
    objective: 'Encontre Ruth à luz do dia, descubra a verdade com o teste do alho e enfrente o cerco final.'
  }
};

export const TRAVEL_LOCATIONS: Record<LocationId, LocationDefinition> = {
  CIMARRON: {
    id: 'CIMARRON',
    name: 'Rua Cimarron',
    subtitle: 'Casa de Robert Neville',
    description: 'Sua base fortificada, garagem, estufa de alho e as casas carbonizadas da vizinhança.',
    mapPos: { x: 0.48, y: 0.56 },
    travelCost: { minutes: 0, fuel: 0 },
    hasScavengeMap: false,
    recommendedAct: 1,
    lootTable: []
  },
  GAS_STATION: {
    id: 'GAS_STATION',
    name: 'Posto de Gasolina (Av. Oeste)',
    subtitle: 'Combustível & Galões',
    description: 'Bombas manuais e tanques subterrâneos para abastecer o jipe e encher galões para o gerador.',
    mapPos: { x: 0.26, y: 0.62 },
    travelCost: { minutes: 20, fuel: 6 },
    hasScavengeMap: true,
    recommendedAct: 1,
    lootTable: [
      { itemId: 'gasoline_can', min: 1, max: 2, weight: 5 },
      { itemId: 'water_bottle', min: 1, max: 2, weight: 2 },
      { itemId: 'battery', min: 1, max: 1, weight: 2 },
      { itemId: 'pistol_ammo', min: 2, max: 4, weight: 1 }
    ]
  },
  FIRE_PIT: {
    id: 'FIRE_PIT',
    name: 'Poço de Fogo (Compton)',
    subtitle: 'Descarte de Corpos',
    description: 'A vala fumegante nos limites de Compton onde Neville descarta os corpos que amanhecem na calçada.',
    mapPos: { x: 0.72, y: 0.74 },
    travelCost: { minutes: 25, fuel: 8 },
    hasScavengeMap: false,
    recommendedAct: 1,
    lootTable: []
  },
  INGLEWOOD_MARKET: {
    id: 'INGLEWOOD_MARKET',
    name: 'Mercado de Inglewood',
    subtitle: 'Suprimentos & Alimentos',
    description: 'Prateleiras poeirentas com enlatados, água, leite condensado, uísque, alho e bandagens.',
    mapPos: { x: 0.22, y: 0.34 },
    travelCost: { minutes: 35, fuel: 12 },
    hasScavengeMap: true,
    recommendedAct: 1,
    lootTable: [
      { itemId: 'canned_food', min: 2, max: 3, weight: 4 },
      { itemId: 'water_bottle', min: 2, max: 3, weight: 4 },
      { itemId: 'milk_can', min: 1, max: 2, weight: 3 },
      { itemId: 'garlic_bulb', min: 2, max: 3, weight: 3 },
      { itemId: 'whiskey', min: 1, max: 2, weight: 2 },
      { itemId: 'bandage', min: 1, max: 2, weight: 2 }
    ]
  },
  SEARS: {
    id: 'SEARS',
    name: 'Loja Sears',
    subtitle: 'Ferramentas, Madeira & Microscópio',
    description: 'Departamento de marcenaria, baterias, espuma acústica, seringas e equipamentos ópticos.',
    mapPos: { x: 0.68, y: 0.44 },
    travelCost: { minutes: 45, fuel: 15 },
    hasScavengeMap: true,
    recommendedAct: 2,
    lootTable: [
      { itemId: 'wood_plank', min: 3, max: 5, weight: 5 },
      { itemId: 'cloth_foam', min: 2, max: 3, weight: 4 },
      { itemId: 'battery', min: 1, max: 2, weight: 3 },
      { itemId: 'syringe', min: 1, max: 2, weight: 3 },
      { itemId: 'pistol_ammo', min: 3, max: 6, weight: 2 }
    ]
  },
  CEMETERY: {
    id: 'CEMETERY',
    name: 'Cemitério · Cripta de Virgínia',
    subtitle: 'Evento Narrativo',
    description: 'O mausoléu silencioso onde repousa Virgínia. Aqui Neville descobre o verdadeiro efeito do sol.',
    mapPos: { x: 0.82, y: 0.26 },
    travelCost: { minutes: 50, fuel: 16 },
    hasScavengeMap: true,
    recommendedAct: 2,
    lootTable: [
      { itemId: 'bandage', min: 1, max: 1, weight: 2 },
      { itemId: 'wood_plank', min: 1, max: 2, weight: 2 }
    ]
  },
  LIBRARY: {
    id: 'LIBRARY',
    name: 'Biblioteca Pública de Los Angeles',
    subtitle: 'Fisiologia, Anatomia & Bacteriologia',
    description: 'Salões silenciosos cheios de tratados médicos essenciais para desvendar a praga no microscópio.',
    mapPos: { x: 0.46, y: 0.18 },
    travelCost: { minutes: 60, fuel: 20 },
    hasScavengeMap: true,
    recommendedAct: 3,
    lootTable: [
      { itemId: 'medical_book', min: 1, max: 2, weight: 5 },
      { itemId: 'syringe', min: 1, max: 1, weight: 3 },
      { itemId: 'water_bottle', min: 1, max: 2, weight: 2 },
      { itemId: 'cloth_foam', min: 1, max: 2, weight: 2 }
    ]
  }
};

export const RUTH_LETTER_TEXT =
  'Robert — Eles me mandaram vigiar você. Somos os vivos que sobreviveram à praga com pílulas que mantêm o bacilo sob controle. Para nós, você é o monstro que mata nossa gente enquanto dormimos. Fuja antes que venham buscá-lo. — Ruth';

export const ENDING_EPILOGUE_TEXT =
  'A nova sociedade ergue-se sobre as cinzas de Los Angeles. Nas celas da madrugada, Robert Neville compreende que os mortos-vivos se foram e os vivos infectados herdaram a Terra. Para eles, o último homem do velho mundo é o terror invisível que caça à luz do dia. Uma nova superstição nasce. Eu sou a lenda.';

export const SAVE_STORAGE_KEY = 'eu_sou_a_lenda_save_v1';

export const ITEM_LABELS: Record<ItemId, string> = {
  garlic_bulb: 'Bulbo de alho',
  garlic_necklace: 'Colar de alho',
  wood_plank: 'Tábua de madeira',
  stake: 'Estaca',
  pistol_ammo: 'Munição .38',
  gasoline_can: 'Galão de gasolina',
  canned_food: 'Comida enlatada',
  frozen_steak: 'Costeleta congelada',
  water_bottle: 'Garrafa de água',
  whiskey: 'Uísque',
  bandage: 'Bandagem',
  cloth_foam: 'Espuma / tecido',
  syringe: 'Seringa',
  blood_sample_living: 'Amostra (vivo)',
  blood_sample_undead: 'Amostra (morto-vivo)',
  medical_book: 'Livro médico',
  milk_can: 'Leite condensado',
  battery: 'Bateria'
};

export function formatItemLabel(itemId: ItemId): string {
  return ITEM_LABELS[itemId] ?? itemId;
}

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
    cloth_foam: 1,
    syringe: 1,
    blood_sample_living: 0,
    blood_sample_undead: 0,
    medical_book: 0,
    milk_can: 1,
    battery: 0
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
      pos: { x: 43.5 * TILE_SIZE, y: 27.5 * TILE_SIZE },
      homePos: { x: 43.5 * TILE_SIZE, y: 27.5 * TILE_SIZE },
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
      backDoorBarred: true,
      backDoorHealth: BACK_DOOR_MAX_HEALTH,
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
      backDoorWorldPos: { ...BACK_DOOR_POS },
      generatorWorldPos: { ...GENERATOR_POS }
    },
    inventory: createInitialInventory(),
    vampires: createInitialVampires(),
    phase2Hooks: {
      microscopeUnlocked: false,
      bacillusDiscovered: false,
      bloodSamplesCollected: 0,
      jeepFuel: JEEP_INITIAL_FUEL,
      jeepUnlocked: true,
      dogTrustLevel: 0,
      dogEncountered: false,
      currentAct: 1,
      sunDiscovered: false,
      sunTestCompleted: false,
      currentLocation: 'CIMARRON',
      visitedLocations: ['CIMARRON'],
      lootedLocationsToday: [],
      jeep: {
        fuel: JEEP_INITIAL_FUEL,
        condition: JEEP_MAX_CONDITION,
        location: 'CIMARRON'
      },
      research: {
        medicalBooks: 0,
        microscopeOwned: false,
        bloodSamples: {
          living: 0,
          undead: 0
        },
        analyzedStages: 0,
        analyzed: false,
        bacillusDiscovered: false
      },
      dog: {
        state: 'ABSENT',
        trust: 0,
        foodOnPorch: false,
        milkOnPorch: false,
        daysTrusted: 0,
        daysSick: 0
      },
      ruth: {
        state: 'ABSENT',
        garlicTested: false,
        letterRead: false,
        finalSiegeActive: false
      },
      ending: {
        reached: false,
        kind: null,
        day: null
      }
    },
    started: false,
    paused: false,
    daySummaryPending: false
  };
}
