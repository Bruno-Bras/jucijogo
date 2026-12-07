import type {
  CampaignAct,
  CraftingRecipeId,
  DamageType,
  DayPhase,
  DogStateKind,
  EndingKind,
  EquippedTool,
  GameOverReason,
  InteractablePrompt,
  ItemId,
  LocationId,
  NarrativeSeverity,
  RuthStateKind,
  Vec2,
  VampireType,
  WeatherType,
  WindowId
} from './types';

export interface GameEventMap {
  'time:phaseChanged': { phase: DayPhase; day: number; isDaylight: boolean };
  'time:dayStarted': { day: number; weather: WeatherType; hangover: boolean };
  'time:watchStopped': { frozenAtMinutes: number };
  'time:watchWound': { displayMinutes: number };

  'survival:changed': { hp: number; sanity: number; hunger: number; thirst: number; stamina: number };
  'survival:hangoverTriggered': { wakeMinute: number };
  'survival:gameOver': { reason: GameOverReason; day: number };

  'house:windowDamaged': { windowId: WindowId; woodHealth: number; source: 'rock' | 'claw' };
  'house:windowBreached': { windowId: WindowId };
  'house:garlicFaded': { windowId: WindowId };
  'house:doorToggled': { barred: boolean; door?: 'front' | 'back' };
  'house:backDoorDamaged': { backDoorHealth: number; breached: boolean };
  'house:mirrorBroken': Record<string, never>;
  'house:generatorStateChanged': { running: boolean; fuel: number; health: number };
  'house:turntableToggled': { playing: boolean };
  'house:foodSpoiled': Record<string, never>;

  'vampire:taunt': { vampireId: string; text: string; pos: Vec2 };
  'vampire:rockThrown': { from: Vec2; to: Vec2; windowId: WindowId };
  'vampire:damaged': {
    vampireId: string;
    type: VampireType;
    damageType: DamageType;
    killed: boolean;
    immuneToBullet: boolean;
    pos: Vec2;
  };
  'vampire:killed': { vampireId: string; type: VampireType; cause: DamageType; pos: Vec2 };
  'vampire:invaded': { vampireId: string; entry: string };
  'vampire:sunBurn': { vampireId: string; pos: Vec2 };

  'combat:pistolFired': { from: Vec2; to: Vec2; hit: boolean };
  'combat:stakeDriven': { pos: Vec2; targetId: string };
  'combat:stakeSwing': { pos: Vec2; dir: Vec2; hit: boolean };
  'combat:hit': {
    pos: Vec2;
    targetId: string;
    damageType: DamageType;
    dir: Vec2;
    immune: boolean;
    killed: boolean;
  };
  'combat:playerHurt': { amount: number; sourceId: string; pos: Vec2; fromDir: Vec2 };

  'travel:departed': { from: LocationId; location: LocationId; minutes: number; fuel: number };
  'travel:arrived': { location: LocationId; minutes: number; fuel: number; firstVisit: boolean };

  'research:sampleCollected': {
    sampleType: 'living' | 'undead';
    vampireId: string;
    totalLiving: number;
    totalUndead: number;
  };
  'research:analysisResult': {
    stage: number;
    success: boolean;
    bacillusDiscovered: boolean;
    sampleType: 'living' | 'undead';
    message: string;
  };

  'campaign:actChanged': { previousAct: CampaignAct; act: CampaignAct; title: string; subtitle: string };
  'campaign:sunDiscovered': { day: number };
  'dog:stateChanged': { previousState: DogStateKind; state: DogStateKind; trust: number };
  'ruth:stateChanged': { previousState: RuthStateKind; state: RuthStateKind };
  'campaign:ending': { kind: EndingKind; day: number; title: string; epilogue: string };

  'narrative:log': { text: string; severity: NarrativeSeverity; timestamp: string };

  'ui:promptChanged': { prompt: InteractablePrompt | null };
  'ui:craftRequested': { recipeId: CraftingRecipeId };
  'ui:windWatchRequested': Record<string, never>;
  'ui:consumeRequested': {
    itemId: Extract<ItemId, 'whiskey' | 'canned_food' | 'frozen_steak' | 'water_bottle' | 'bandage' | 'milk_can'>;
  };
  'ui:toolSelected': { tool: EquippedTool };
  'ui:startRequested': Record<string, never>;
  'ui:restartRequested': Record<string, never>;
  'ui:sleepRequested': Record<string, never>;
  'ui:toggleCraftModal': { open?: boolean };
  'ui:toggleMicroscopeModal': { open?: boolean };
  'ui:openWorldMap': Record<string, never>;
  'ui:travelRequested': { location: LocationId };
}

export type EventKey = keyof GameEventMap;
export type EventHandler<K extends EventKey> = (payload: GameEventMap[K]) => void;

export class TypedEventBus {
  private readonly listeners = new Map<EventKey, Set<EventHandler<never>>>();

  on<K extends EventKey>(event: K, handler: EventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<never>);
    return () => {
      set?.delete(handler as EventHandler<never>);
    };
  }

  emit<K extends EventKey>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      (fn as EventHandler<K>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
