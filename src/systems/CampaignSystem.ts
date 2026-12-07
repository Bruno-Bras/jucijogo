import {
  ACT_METADATA,
  ENDING_EPILOGUE_TEXT
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { ActMetadata, CampaignAct, GameState } from '../core/types';
import { logNarrative } from './systemHelpers';

export function getCurrentActMetadata(state: GameState): ActMetadata {
  return ACT_METADATA[state.phase2Hooks.currentAct];
}

/**
 * Evaluates campaign milestones and day count to monotonically advance currentAct (1..5).
 */
export function syncCampaignAct(state: GameState, bus: TypedEventBus): CampaignAct {
  const hooks = state.phase2Hooks;
  const previousAct = hooks.currentAct;
  let targetAct: CampaignAct = previousAct;

  const day = state.time.day;
  const hasResearchProgress =
    hooks.research.medicalBooks > 0 ||
    hooks.research.microscopeOwned ||
    hooks.research.bloodSamples.living + hooks.research.bloodSamples.undead > 0;

  const bacillusDone = hooks.research.bacillusDiscovered || hooks.bacillusDiscovered;
  const scienceCompleted = hooks.sunDiscovered && bacillusDone;

  if (targetAct < 2 && (hooks.sunDiscovered || day >= 4)) {
    targetAct = 2;
  }
  if (targetAct < 3 && ((hooks.sunDiscovered && hooks.sunTestCompleted) || hasResearchProgress || day >= 7)) {
    targetAct = 3;
  }
  if (targetAct < 4 && (bacillusDone || day >= 13)) {
    targetAct = 4;
  }
  if (
    targetAct < 5 &&
    scienceCompleted &&
    (hooks.dog.state === 'GONE' || hooks.ruth.state !== 'ABSENT' || day >= 16)
  ) {
    targetAct = 5;
  }

  if (targetAct !== previousAct) {
    hooks.currentAct = targetAct;
    const meta = ACT_METADATA[targetAct];
    bus.emit('campaign:actChanged', {
      previousAct,
      act: targetAct,
      title: meta.title,
      subtitle: meta.subtitle
    });
    logNarrative(state, bus, `${meta.title} — ${meta.objective}`, 'info');
  }

  return hooks.currentAct;
}

/**
 * Unlocks the Cemetery / Virginia's crypt discovery: sunlight kills undead instantly.
 * Unlocks dragging comatose bodies into sunlight [F].
 */
export function discoverSunAtCemetery(state: GameState, bus: TypedEventBus): boolean {
  if (state.phase2Hooks.sunDiscovered) {
    return false;
  }

  state.phase2Hooks.sunDiscovered = true;
  bus.emit('campaign:sunDiscovered', { day: state.time.day });
  logNarrative(
    state,
    bus,
    'Na Cripta de Virgínia você compreende a verdade: a luz direta do sol destrói os vampiros! Arrastar corpos para o sol [F] foi desbloqueado.',
    'info'
  );
  syncCampaignAct(state, bus);
  return true;
}

/**
 * Resolves the book-faithful climax ("Eu Sou a Lenda") when the New Society siege ends.
 */
export function triggerLegendEnding(state: GameState, bus: TypedEventBus): boolean {
  if (state.phase2Hooks.ending.reached) {
    return false;
  }

  state.phase2Hooks.ruth.finalSiegeActive = false;
  if (state.phase2Hooks.ruth.state !== 'GONE') {
    const prev = state.phase2Hooks.ruth.state;
    state.phase2Hooks.ruth.state = 'GONE';
    bus.emit('ruth:stateChanged', { previousState: prev, state: 'GONE' });
  }

  state.phase2Hooks.ending = {
    reached: true,
    kind: 'I_AM_LEGEND',
    day: state.time.day
  };

  bus.emit('campaign:ending', {
    kind: 'I_AM_LEGEND',
    day: state.time.day,
    title: 'Eu Sou a Lenda',
    epilogue: ENDING_EPILOGUE_TEXT
  });
  logNarrative(state, bus, 'Eu Sou a Lenda — O último homem do velho mundo tornou-se mito.', 'info');
  return true;
}
