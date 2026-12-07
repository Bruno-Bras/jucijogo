import { RUTH_LETTER_TEXT } from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, RuthStateKind } from '../core/types';
import { syncCampaignAct, triggerLegendEnding } from './CampaignSystem';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

function setRuthState(state: GameState, nextState: RuthStateKind, bus: TypedEventBus): void {
  const prev = state.phase2Hooks.ruth.state;
  if (prev === nextState) return;
  state.phase2Hooks.ruth.state = nextState;
  bus.emit('ruth:stateChanged', {
    previousState: prev,
    state: nextState
  });
}

/**
 * Spawns Ruth in daylight on Cimarron Street during Act 5 (or Day 16+).
 */
export function spawnRuthIfReady(state: GameState, bus: TypedEventBus): boolean {
  const ruth = state.phase2Hooks.ruth;
  if (ruth.state !== 'ABSENT') return false;
  if (!state.time.isDaylight) return false;
  const scienceCompleted =
    state.phase2Hooks.sunDiscovered &&
    (state.phase2Hooks.research.bacillusDiscovered || state.phase2Hooks.bacillusDiscovered);
  if (!scienceCompleted) return false;
  if (state.phase2Hooks.currentAct < 5 && state.time.day < 16) return false;

  setRuthState(state, 'MET', bus);
  logNarrative(
    state,
    bus,
    'Em plena luz do dia, uma mulher caminha pela Rua Cimarron: é Ruth! Converse com ela na rua.',
    'info'
  );
  syncCampaignAct(state, bus);
  return true;
}

/**
 * Brings Ruth inside Neville's house after meeting her in daylight.
 */
export function bringRuthIntoHouse(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  const ruth = state.phase2Hooks.ruth;
  if (ruth.state !== 'MET') {
    return false;
  }

  setRuthState(state, 'IN_HOUSE', bus);
  state.survival.sanity = clampStat(state.survival.sanity + 10);
  emitSurvivalChanged(state, bus);
  logNarrative(
    state,
    bus,
    'Você convenceu Ruth a entrar na casa (+10 Sanidade). Estranhamente, ela recua diante do cheiro de alho — teste a reação dela com alho!',
    'info'
  );
  return true;
}

/**
 * Performs Neville's garlic reaction test on Ruth, revealing she is a spy of the New Society
 * and triggering her letter + the final siege climax.
 */
export function testRuthWithGarlic(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  const ruth = state.phase2Hooks.ruth;
  if (ruth.state !== 'IN_HOUSE') {
    return false;
  }

  const hasGarlic =
    state.inventory.garlic_bulb > 0 || state.inventory.garlic_necklace > 0;
  if (!hasGarlic) {
    logNarrative(
      state,
      bus,
      'Você precisa de um bulbo ou colar de alho no inventário para testar a reação de Ruth.',
      'warning'
    );
    return false;
  }

  ruth.garlicTested = true;
  ruth.letterRead = true;
  ruth.finalSiegeActive = true;
  setRuthState(state, 'REVEALED', bus);

  logNarrative(
    state,
    bus,
    'Ruth entra em pânico ao ver o alho, golpeia Neville e foge deixando um bilhete sobre a mesa!',
    'danger'
  );
  logNarrative(state, bus, `Carta de Ruth: "${RUTH_LETTER_TEXT}"`, 'warning');
  logNarrative(
    state,
    bus,
    'A Nova Sociedade dos Vivos Infectados marcha sobre a Rua Cimarron! Prepare-se para o cerco final.',
    'danger'
  );
  return true;
}

/**
 * Concludes the final siege by the New Society and triggers the book-faithful "Eu Sou a Lenda" ending.
 */
export function resolveRuthFinalSiege(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  const ruth = state.phase2Hooks.ruth;
  if (ruth.state !== 'REVEALED' && !ruth.finalSiegeActive) {
    return false;
  }
  const societyRaiders = state.vampires.filter((v) => v.id.startsWith('vamp-society-'));
  if (societyRaiders.length === 0) {
    logNarrative(
      state,
      bus,
      'O cerco da Nova Sociedade ainda não começou — aguarde a invasão noturna na Rua Cimarron.',
      'warning'
    );
    return false;
  }
  const activeRaiders = societyRaiders.filter((v) => v.state !== 'DEAD');
  if (activeRaiders.length > 0) {
    const firstIdMatch = /^vamp-society-d(\d+)-/.exec(societyRaiders[0].id);
    const inferredStartDay = firstIdMatch ? Number(firstIdMatch[1]) : state.time.day;
    const siegeStartDay = ruth.siegeStartDay ?? inferredStartDay;
    const survivedNightToDawn =
      Boolean(ruth.siegeSurvivedDawn) ||
      (state.time.phase === 'DAWN' && state.time.day > siegeStartDay);
    if (!survivedNightToDawn) {
      logNarrative(
        state,
        bus,
        `O cerco final continua! Ainda há ${activeRaiders.length} invasor(es) da Nova Sociedade ativos — derrote-os ou resista até o amanhecer.`,
        'warning'
      );
      return false;
    }
  }
  return triggerLegendEnding(state, bus);
}
