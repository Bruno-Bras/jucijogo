export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Direction = 'down' | 'left' | 'right' | 'up';

export type DayPhase = 'DAWN' | 'DAY' | 'DUSK' | 'NIGHT';

export type WeatherType = 'CLEAR' | 'OVERCAST' | 'DUST_STORM';

export interface TimeWeatherState {
  day: number;
  /** Minutes elapsed in the current day [0, 1440). Starts at 330 (05:30). */
  timeOfDayMinutes: number;
  phase: DayPhase;
  weather: WeatherType;
  /** Minutes remaining before the wristwatch stops if not wound. */
  watchWoundMinutesRemaining: number;
  /** Time shown on the wristwatch; freezes silently when watchStopped is true. */
  watchDisplayMinutes: number;
  watchStopped: boolean;
  /** True between 05:30 and 18:20 (sunlight kills exposed vampires). */
  isDaylight: boolean;
}

export type EquippedTool = 'stake_hammer' | 'pistol' | 'repair_hammer';

export type GameOverReason = 'DIED' | 'INSANITY';

export interface PlayerSurvivalState {
  hp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  sanity: number;
  whiskeyDosesTonight: number;
  hangoverActive: boolean;
  accuracyMultiplier: number;
  moveSpeedMultiplier: number;
  isIndoors: boolean;
  staringPeepholeSeconds: number;
  equippedTool: EquippedTool;
  draggingVampireId: string | null;
  alive: boolean;
  gameOverReason: GameOverReason | null;
}

export type WindowId =
  | 'win-front-1'
  | 'win-front-2'
  | 'win-west-1'
  | 'win-west-2'
  | 'win-east-1'
  | 'win-back-1';

export interface WindowDefense {
  id: WindowId;
  label: string;
  /** Plywood plank integrity [0, 100]. 0 means breached. */
  woodHealth: number;
  /** Remaining garlic potency in days [0, 3]. <= 0 offers no repellency. */
  garlicFreshnessDays: number;
  breached: boolean;
  worldPos: Vec2;
}

export interface HouseDefenseState {
  windows: Record<WindowId, WindowDefense>;
  doorBarred: boolean;
  doorHealth: number;
  mirrorIntact: boolean;
  garageDoorClosed: boolean;
  generatorRunning: boolean;
  generatorFuel: number;
  generatorHealth: number;
  freezerPowered: boolean;
  freezerOfflineHours: number;
  frozenFoodSpoiled: boolean;
  turntablePlaying: boolean;
  soundproofingInstalled: boolean;
  dustShelterBuilt: boolean;
  garlicPlantsReady: number;
  corpsesOnSidewalk: number;
  doorWorldPos: Vec2;
  generatorWorldPos: Vec2;
}

export type ItemId =
  | 'garlic_bulb'
  | 'garlic_necklace'
  | 'wood_plank'
  | 'stake'
  | 'pistol_ammo'
  | 'gasoline_can'
  | 'canned_food'
  | 'frozen_steak'
  | 'water_bottle'
  | 'whiskey'
  | 'bandage'
  | 'cloth_foam';

export type InventoryState = Record<ItemId, number>;

export type CraftingRecipeId =
  | 'craft_stake'
  | 'craft_garlic_necklace'
  | 'craft_soundproofing'
  | 'cook_steak';

export type VampireType = 'LIVING_INFECTED' | 'UNDEAD' | 'BEN_CORTMAN';

export type VampireAIState =
  | 'COMA_DAY'
  | 'STALKING'
  | 'SIEGE_THROW_ROCK'
  | 'REPELLED_BY_GARLIC'
  | 'ATTACK_WINDOW'
  | 'SABOTAGE_GENERATOR'
  | 'BREACH_PURSUE'
  | 'BURNING_IN_SUN'
  | 'STUNNED'
  | 'DEAD';

export type DamageType = 'BULLET' | 'MELEE' | 'STAKE' | 'SUNLIGHT';

export interface VampireEntityState {
  id: string;
  name: string;
  type: VampireType;
  state: VampireAIState;
  pos: Vec2;
  homePos: Vec2;
  hp: number;
  maxHp: number;
  speed: number;
  targetWindowId: WindowId | null;
  stunTimer: number;
  actionCooldown: number;
  tauntCooldown: number;
  sunExposureTimer: number;
  isInsideHouse: boolean;
  isDragged: boolean;
  lastTaunt: string | null;
}

export type InteractableKind =
  | 'front_door'
  | 'peephole'
  | 'window'
  | 'turntable'
  | 'whiskey_bar'
  | 'sink'
  | 'stove'
  | 'freezer'
  | 'bed'
  | 'workbench'
  | 'bathroom_meds'
  | 'garage_door'
  | 'generator'
  | 'greenhouse'
  | 'loot_crate'
  | 'corpse_pile';

export interface InteractablePrompt {
  id: string;
  kind: InteractableKind;
  label: string;
  keyHint: string;
  secondaryHint?: string;
  windowId?: WindowId;
}

export interface Phase2HooksState {
  microscopeUnlocked: boolean;
  bacillusDiscovered: boolean;
  bloodSamplesCollected: number;
  jeepFuel: number;
  jeepUnlocked: boolean;
  dogTrustLevel: number;
  dogEncountered: boolean;
  currentAct: 1 | 2 | 3 | 4 | 5;
}

export type NarrativeSeverity = 'info' | 'warning' | 'danger' | 'taunt';

export interface NarrativeEntry {
  id: number;
  timestamp: string;
  text: string;
  severity: NarrativeSeverity;
}

export interface GameState {
  time: TimeWeatherState;
  survival: PlayerSurvivalState;
  house: HouseDefenseState;
  inventory: InventoryState;
  vampires: VampireEntityState[];
  phase2Hooks: Phase2HooksState;
  started: boolean;
  paused: boolean;
  daySummaryPending: boolean;
}
