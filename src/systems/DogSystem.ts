import {
  DOG_DAYS_BEFORE_SICK,
  DOG_DAYS_SICK_BEFORE_DEATH,
  DOG_ENTER_HOUSE_TRUST,
  DOG_SANITY_BONUS_ON_TRUST,
  DOG_TRUST_MAX
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { DogStateKind, GameState } from '../core/types';
import { syncCampaignAct } from './CampaignSystem';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

const FOOD_TRUST_GAIN = 25;
const MILK_TRUST_GAIN = 30;
const SPRINT_SCARE_PENALTY = 25;
const WALK_SCARE_PENALTY = 15;

function setDogState(state: GameState, nextState: DogStateKind, bus: TypedEventBus): void {
  const prev = state.phase2Hooks.dog.state;
  if (prev === nextState) return;
  state.phase2Hooks.dog.state = nextState;
  state.phase2Hooks.dogEncountered = nextState !== 'ABSENT';
  bus.emit('dog:stateChanged', {
    previousState: prev,
    state: nextState,
    trust: state.phase2Hooks.dog.trust
  });
}

function applyDogTrustGain(state: GameState, gain: number, bus: TypedEventBus): void {
  const dog = state.phase2Hooks.dog;
  dog.trust = Math.min(DOG_TRUST_MAX, Math.max(0, dog.trust + gain));
  state.phase2Hooks.dogTrustLevel = dog.trust;

  if (dog.state === 'WARY' && dog.trust >= DOG_ENTER_HOUSE_TRUST) {
    setDogState(state, 'TRUSTING', bus);
    state.survival.sanity = clampStat(state.survival.sanity + DOG_SANITY_BONUS_ON_TRUST);
    emitSurvivalChanged(state, bus);
    logNarrative(
      state,
      bus,
      `O vira-lata finalmente entrou na casa e deitou aos pés de Neville! (+${DOG_SANITY_BONUS_ON_TRUST} Sanidade)`,
      'info'
    );
  }
}

/**
 * Spawns the stray dog on Cimarron Street during daylight in Act 4 (or Day 13+).
 */
export function spawnDogIfReady(state: GameState, bus: TypedEventBus): boolean {
  const dog = state.phase2Hooks.dog;
  if (dog.state !== 'ABSENT') return false;
  if (!state.time.isDaylight) return false;
  if (state.phase2Hooks.currentAct < 4 && state.time.day < 13) return false;

  setDogState(state, 'WARY', bus);
  logNarrative(
    state,
    bus,
    'Um cão vira-lata solitário fareja a Rua Cimarron à luz do dia! Deixe comida ou leite na varanda sem assustá-lo.',
    'info'
  );
  syncCampaignAct(state, bus);
  return true;
}

/**
 * Places food or milk on the porch bowl for the dog.
 * During daylight while the dog is WARY, the dog cautiously feeds and gains trust.
 */
export function leaveFoodForDog(
  state: GameState,
  itemId: 'canned_food' | 'frozen_steak' | 'milk_can',
  bus: TypedEventBus
): boolean {
  if (!state.survival.alive) return false;
  const dog = state.phase2Hooks.dog;

  if (dog.state === 'GONE') {
    logNarrative(state, bus, 'A tigela da varanda permanece vazia. O cão já se foi.', 'info');
    return false;
  }

  if (state.inventory[itemId] <= 0) {
    logNarrative(state, bus, 'Você não possui esse alimento para deixar na varanda.', 'warning');
    return false;
  }

  if (itemId === 'frozen_steak' && state.house.frozenFoodSpoiled) {
    logNarrative(state, bus, 'A carne está estragada — o cão não comeria isso.', 'warning');
    return false;
  }

  state.inventory[itemId] -= 1;

  if (itemId === 'milk_can') {
    dog.milkOnPorch = true;
  } else {
    dog.foodOnPorch = true;
  }

  if (dog.state === 'WARY' && state.time.isDaylight) {
    const gain = itemId === 'milk_can' ? MILK_TRUST_GAIN : FOOD_TRUST_GAIN;
    dog.milkOnPorch = false;
    dog.foodOnPorch = false;
    logNarrative(
      state,
      bus,
      itemId === 'milk_can'
        ? 'O cão lambeu o leite na varanda antes de recuar um passo.'
        : 'O cão devorou a comida na varanda, observando Neville de soslaio.',
      'info'
    );
    applyDogTrustGain(state, gain, bus);
    return true;
  }

  if (dog.state === 'TRUSTING') {
    state.survival.sanity = clampStat(state.survival.sanity + 6);
    emitSurvivalChanged(state, bus);
    logNarrative(state, bus, 'Você alimentou o cão dentro de casa (+6 Sanidade).', 'info');
    dog.milkOnPorch = false;
    dog.foodOnPorch = false;
    return true;
  }

  logNarrative(state, bus, 'Você deixou provisões na tigela da varanda.', 'info');
  return true;
}

/**
 * Scares the wary dog if Neville approaches suddenly or sprints nearby.
 */
export function approachDogSuddenly(
  state: GameState,
  isSprinting: boolean,
  bus: TypedEventBus
): boolean {
  const dog = state.phase2Hooks.dog;
  if (dog.state !== 'WARY') return false;

  const penalty = isSprinting ? SPRINT_SCARE_PENALTY : WALK_SCARE_PENALTY;
  dog.trust = Math.max(0, dog.trust - penalty);
  state.phase2Hooks.dogTrustLevel = dog.trust;

  bus.emit('dog:stateChanged', {
    previousState: 'WARY',
    state: 'WARY',
    trust: dog.trust
  });
  logNarrative(
    state,
    bus,
    'Você se aproximou rápido demais! Assustado, o cão disparou pela Rua Cimarron.',
    'warning'
  );
  return true;
}

export function interactWithDog(state: GameState, bus: TypedEventBus): boolean {
  const dog = state.phase2Hooks.dog;
  if (dog.state === 'TRUSTING') {
    state.survival.sanity = clampStat(state.survival.sanity + 4);
    emitSurvivalChanged(state, bus);
    logNarrative(
      state,
      bus,
      'O cão repousa perto de Neville. Pela primeira vez em meses, a casa não parece tão silenciosa (+4 Sanidade).',
      'info'
    );
    return true;
  }
  if (dog.state === 'SICK') {
    logNarrative(
      state,
      bus,
      'O cachorro treme sob o cobertor. O bacilo também o infectou — não há cura à vista.',
      'warning'
    );
    return true;
  }
  return false;
}

/**
 * Advances daily dog narrative arc (porch feeding, sickness, and faithful tragic death).
 */
export function advanceDogDay(state: GameState, bus: TypedEventBus): void {
  const dog = state.phase2Hooks.dog;

  if (dog.state === 'ABSENT') {
    spawnDogIfReady(state, bus);
    return;
  }

  if (dog.state === 'WARY') {
    let gain = 0;
    if (dog.foodOnPorch) {
      gain += FOOD_TRUST_GAIN;
      dog.foodOnPorch = false;
    }
    if (dog.milkOnPorch) {
      gain += MILK_TRUST_GAIN;
      dog.milkOnPorch = false;
    }
    if (gain > 0) {
      applyDogTrustGain(state, gain, bus);
    }
    return;
  }

  if (dog.state === 'TRUSTING') {
    dog.daysTrusted += 1;
    if (dog.daysTrusted >= DOG_DAYS_BEFORE_SICK) {
      setDogState(state, 'SICK', bus);
      state.survival.sanity = clampStat(state.survival.sanity - 12);
      emitSurvivalChanged(state, bus);
      logNarrative(
        state,
        bus,
        'O cão começou a mancar e recusa comida. A infecção também atingiu seu único companheiro (-12 Sanidade).',
        'danger'
      );
    }
    return;
  }

  if (dog.state === 'SICK') {
    dog.daysSick += 1;
    if (dog.daysSick >= DOG_DAYS_SICK_BEFORE_DEATH) {
      setDogState(state, 'GONE', bus);
      state.survival.sanity = clampStat(state.survival.sanity - 18);
      emitSurvivalChanged(state, bus);
      logNarrative(
        state,
        bus,
        'Durante a noite, o cão parou de respirar. Neville o enterra no quintal sob um silêncio esmagador (-18 Sanidade).',
        'danger'
      );
      syncCampaignAct(state, bus);
    }
  }
}
