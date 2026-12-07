import {
  HANGOVER_DOSE_THRESHOLD,
  SOUNDPROOFING_SANITY_REDUCTION,
  WHISKEY_SANITY_BOOST
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, ItemId, VampireAIState } from '../core/types';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

export type ConsumeItemId = Extract<
  ItemId,
  'whiskey' | 'canned_food' | 'frozen_steak' | 'water_bottle' | 'bandage' | 'milk_can'
>;

export interface SurvivalUpdateOptions {
  isSprinting?: boolean;
}

const HUNGER_DRAIN_PER_SEC = 0.085;
const THIRST_DRAIN_PER_SEC = 0.11;
const DUST_STORM_THIRST_MULT = 2.5;
const STARVATION_HP_DRAIN_PER_SEC = 0.8;
const DEHYDRATION_HP_DRAIN_PER_SEC = 1.0;

const SPRINT_STAMINA_DRAIN_PER_SEC = 14;
const DRAG_STAMINA_DRAIN_PER_SEC = 4;
const STAMINA_RECOVERY_INDOORS_PER_SEC = 12;
const STAMINA_RECOVERY_OUTDOORS_PER_SEC = 7;

const DARKNESS_SANITY_DRAIN_PER_SEC = 0.45;
const BASE_SIEGE_SANITY_DRAIN_PER_SEC = 0.4;
const EXTRA_BESIEGER_SANITY_DRAIN_PER_SEC = 0.08;
const CORPSE_SANITY_DRAIN_PER_SEC = 0.15;
const PEEPHOLE_SANITY_DRAIN_PER_SEC = 0.65;
const PEEPHOLE_GRACE_SECONDS = 5;
const CLASSICAL_MUSIC_SANITY_RESTORE_PER_SEC = 0.8;

const ACTIVE_SIEGE_STATES: ReadonlySet<VampireAIState> = new Set([
  'STALKING',
  'SIEGE_THROW_ROCK',
  'REPELLED_BY_GARLIC',
  'ATTACK_WINDOW',
  'SABOTAGE_GENERATOR',
  'BREACH_PURSUE'
]);

/**
 * Checks HP and Sanity thresholds, transitioning to Game Over exactly once.
 */
export function checkGameOver(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return true;

  if (state.survival.hp <= 0) {
    state.survival.hp = 0;
    state.survival.alive = false;
    state.survival.gameOverReason = 'DIED';
    bus.emit('survival:gameOver', { reason: 'DIED', day: state.time.day });
    logNarrative(state, bus, 'Robert Neville sucumbiu aos ferimentos na Rua Cimarron.', 'danger');
    return true;
  }

  if (state.survival.sanity <= 0) {
    state.survival.sanity = 0;
    state.survival.alive = false;
    state.survival.gameOverReason = 'INSANITY';
    bus.emit('survival:gameOver', { reason: 'INSANITY', day: state.time.day });
    logNarrative(
      state,
      bus,
      'A solidão e os gritos da noite quebraram a sanidade de Robert Neville.',
      'danger'
    );
    return true;
  }

  return false;
}

function computeSiegeSanityDrain(state: GameState): number {
  if (state.time.phase !== 'NIGHT') return 0;

  let benAlive = false;
  let activeBesiegers = 0;

  for (const v of state.vampires) {
    if (v.state === 'DEAD') continue;
    if (v.type === 'BEN_CORTMAN') {
      benAlive = true;
    }
    if (ACTIVE_SIEGE_STATES.has(v.state)) {
      activeBesiegers += 1;
    }
  }

  if (!benAlive && activeBesiegers === 0) return 0;

  const extraCount = Math.max(0, Math.min(3, activeBesiegers - 1));
  const rawDrain = BASE_SIEGE_SANITY_DRAIN_PER_SEC + extraCount * EXTRA_BESIEGER_SANITY_DRAIN_PER_SEC;
  const mitigation = state.house.soundproofingInstalled ? 1 - SOUNDPROOFING_SANITY_REDUCTION : 1;
  return rawDrain * mitigation;
}

/**
 * Updates hunger, thirst, stamina, sanity, and starvation/dehydration HP loss.
 */
export function updateSurvival(
  state: GameState,
  dtSeconds: number,
  bus: TypedEventBus,
  options?: SurvivalUpdateOptions
): void {
  if (!state.survival.alive || state.paused || dtSeconds <= 0) return;

  const survival = state.survival;

  // Hunger & thirst
  survival.hunger = clampStat(survival.hunger - HUNGER_DRAIN_PER_SEC * dtSeconds);

  const outdoorsDustStorm = !survival.isIndoors && state.time.weather === 'DUST_STORM';
  const thirstRate = THIRST_DRAIN_PER_SEC * (outdoorsDustStorm ? DUST_STORM_THIRST_MULT : 1);
  survival.thirst = clampStat(survival.thirst - thirstRate * dtSeconds);

  // Starvation / dehydration damage
  if (survival.hunger <= 0) {
    survival.hp = clampStat(survival.hp - STARVATION_HP_DRAIN_PER_SEC * dtSeconds);
  }
  if (survival.thirst <= 0) {
    survival.hp = clampStat(survival.hp - DEHYDRATION_HP_DRAIN_PER_SEC * dtSeconds);
  }

  // Stamina drain / recovery
  const isDragging = survival.draggingVampireId !== null;
  if (options?.isSprinting) {
    survival.stamina = clampStat(survival.stamina - SPRINT_STAMINA_DRAIN_PER_SEC * dtSeconds);
  } else if (isDragging) {
    survival.stamina = clampStat(survival.stamina - DRAG_STAMINA_DRAIN_PER_SEC * dtSeconds);
  } else {
    const recoveryRate = survival.isIndoors
      ? STAMINA_RECOVERY_INDOORS_PER_SEC
      : STAMINA_RECOVERY_OUTDOORS_PER_SEC;
    survival.stamina = clampStat(survival.stamina + recoveryRate * dtSeconds);
  }

  // Sanity drains & classical music recovery
  let sanityDelta = 0;

  if (!state.time.isDaylight && !state.house.generatorRunning) {
    sanityDelta -= DARKNESS_SANITY_DRAIN_PER_SEC * dtSeconds;
  }

  sanityDelta -= computeSiegeSanityDrain(state) * dtSeconds;

  if (state.house.corpsesOnSidewalk > 0) {
    const corpseFactor = Math.min(state.house.corpsesOnSidewalk, 5);
    sanityDelta -= CORPSE_SANITY_DRAIN_PER_SEC * corpseFactor * dtSeconds;
  }

  if (survival.staringPeepholeSeconds > PEEPHOLE_GRACE_SECONDS) {
    sanityDelta -= PEEPHOLE_SANITY_DRAIN_PER_SEC * dtSeconds;
  }

  if (state.house.generatorRunning && state.house.turntablePlaying) {
    sanityDelta += CLASSICAL_MUSIC_SANITY_RESTORE_PER_SEC * dtSeconds;
  }

  survival.sanity = clampStat(survival.sanity + sanityDelta);

  checkGameOver(state, bus);
  emitSurvivalChanged(state, bus);
}

/**
 * Consumes a survival item from inventory and applies its effects.
 */
export function consumeItem(state: GameState, itemId: ConsumeItemId, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;

  if (state.inventory[itemId] <= 0) {
    logNarrative(state, bus, 'Você não possui esse suprimento no inventário.', 'warning');
    return false;
  }

  state.inventory[itemId] -= 1;

  switch (itemId) {
    case 'whiskey': {
      state.survival.sanity = clampStat(state.survival.sanity + WHISKEY_SANITY_BOOST);
      const isEveningOrNight = state.time.phase === 'DUSK' || state.time.phase === 'NIGHT';
      if (isEveningOrNight) {
        state.survival.whiskeyDosesTonight += 1;
      }
      if (isEveningOrNight && state.survival.whiskeyDosesTonight > HANGOVER_DOSE_THRESHOLD) {
        logNarrative(
          state,
          bus,
          'Mais uma dose de uísque (+35 Sanidade). A ressaca de amanhã vai cobrar caro.',
          'warning'
        );
      } else {
        logNarrative(
          state,
          bus,
          'Você bebe uma dose de uísque para silenciar os pensamentos (+35 Sanidade).',
          'info'
        );
      }
      break;
    }
    case 'canned_food': {
      state.survival.hunger = clampStat(state.survival.hunger + 35);
      state.survival.hp = clampStat(state.survival.hp + 4);
      logNarrative(state, bus, 'Você comeu comida enlatada (+35 Fome).', 'info');
      break;
    }
    case 'frozen_steak': {
      if (!state.house.frozenFoodSpoiled) {
        state.survival.hunger = clampStat(state.survival.hunger + 50);
        state.survival.sanity = clampStat(state.survival.sanity + 8);
        state.survival.hp = clampStat(state.survival.hp + 8);
        logNarrative(state, bus, 'Você comeu uma costeleta bem conservada (+50 Fome, +8 Sanidade).', 'info');
      } else {
        state.survival.hp = clampStat(state.survival.hp - 18);
        state.survival.hunger = clampStat(state.survival.hunger + 12);
        state.survival.sanity = clampStat(state.survival.sanity - 10);
        logNarrative(
          state,
          bus,
          'A carne do freezer estava estragada! Intoxicação severa (-18 Saúde, -10 Sanidade).',
          'danger'
        );
      }
      break;
    }
    case 'water_bottle': {
      state.survival.thirst = clampStat(state.survival.thirst + 45);
      state.survival.stamina = clampStat(state.survival.stamina + 10);
      logNarrative(state, bus, 'Você bebeu água fresca (+45 Sede).', 'info');
      break;
    }
    case 'bandage': {
      state.survival.hp = clampStat(state.survival.hp + 35);
      logNarrative(state, bus, 'Você aplicou curativos e iodo nos ferimentos (+35 Saúde).', 'info');
      break;
    }
    case 'milk_can': {
      state.survival.thirst = clampStat(state.survival.thirst + 25);
      state.survival.hunger = clampStat(state.survival.hunger + 15);
      logNarrative(state, bus, 'Você bebeu leite condensado (+25 Sede, +15 Fome).', 'info');
      break;
    }
  }

  checkGameOver(state, bus);
  emitSurvivalChanged(state, bus);
  return true;
}
