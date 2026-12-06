import type {
  CraftingRecipeId,
  DamageType,
  DayPhase,
  EquippedTool,
  GameOverReason,
  InteractablePrompt,
  ItemId,
  NarrativeSeverity,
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
  'house:doorToggled': { barred: boolean };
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
  'combat:playerHurt': { amount: number; sourceId: string };

  'narrative:log': { text: string; severity: NarrativeSeverity; timestamp: string };

  'ui:promptChanged': { prompt: InteractablePrompt | null };
  'ui:craftRequested': { recipeId: CraftingRecipeId };
  'ui:windWatchRequested': Record<string, never>;
  'ui:consumeRequested': { itemId: Extract<ItemId, 'whiskey' | 'canned_food' | 'frozen_steak' | 'water_bottle' | 'bandage'> };
  'ui:toolSelected': { tool: EquippedTool };
  'ui:startRequested': Record<string, never>;
  'ui:restartRequested': Record<string, never>;
  'ui:sleepRequested': Record<string, never>;
  'ui:toggleCraftModal': { open?: boolean };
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
