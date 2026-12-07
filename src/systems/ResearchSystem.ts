import { hasLineOfSight } from '../combat/CombatSystem';
import {
  MEDICAL_BOOKS_REQUIRED,
  MICROSCOPE_STAGES,
  MICROSCOPE_TOTAL_STAGES,
  SYRINGE_RANGE_PX
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, MicroscopeStageConfig, Rect, VampireEntityState, Vec2 } from '../core/types';
import { syncCampaignAct } from './CampaignSystem';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

export interface CollectSampleResult {
  collected: boolean;
  sampleType?: 'living' | 'undead';
  vampireId?: string;
  reason?: string;
}

export type MicroscopeBlockCode =
  | 'NO_MICROSCOPE'
  | 'NO_BOOKS'
  | 'DUST_STORM'
  | 'NO_SAMPLES'
  | 'ALREADY_COMPLETE';

export interface MicroscopeCheckResult {
  ok: boolean;
  code?: MicroscopeBlockCode;
  reason?: string;
  nextStage: MicroscopeStageConfig | null;
}

export interface MicroscopeAlignmentResult {
  inFocus: boolean;
  inLight: boolean;
  aligned: boolean;
  clarity: number;
}

export interface MicroscopeAnalysisResult {
  success: boolean;
  stage: number;
  bacillusDiscovered: boolean;
  clarity: number;
  message: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function distanceToInterval(value: number, min: number, max: number): number {
  if (value < min) return min - value;
  if (value > max) return value - max;
  return 0;
}

/**
 * Uses a syringe to draw a blood sample from a nearby comatose vampire (living vs undead).
 */
export function collectBloodSample(
  state: GameState,
  playerPos: Vec2,
  bus: TypedEventBus,
  wallRectsOverride?: readonly Rect[]
): CollectSampleResult {
  if (!state.survival.alive) {
    return { collected: false, reason: 'Neville não pode coletar amostras.' };
  }

  if (state.inventory.syringe <= 0) {
    const msg = 'Sem seringas estéreis! Procure na Sears ou Biblioteca.';
    logNarrative(state, bus, msg, 'warning');
    return { collected: false, reason: msg };
  }

  let closest: VampireEntityState | null = null;
  let closestDist = Infinity;

  for (const v of state.vampires) {
    if (v.state !== 'COMA_DAY' || v.sampleCollected) continue;
    const d = Math.hypot(v.pos.x - playerPos.x, v.pos.y - playerPos.y);
    if (
      d <= SYRINGE_RANGE_PX &&
      d < closestDist &&
      hasLineOfSight(playerPos, v.pos, state, true, wallRectsOverride)
    ) {
      closestDist = d;
      closest = v;
    }
  }

  if (!closest) {
    const msg = 'Aproxime-se de um vampiro adormecido (COMA) ainda não coletado para usar a seringa.';
    logNarrative(state, bus, msg, 'info');
    return { collected: false, reason: msg };
  }

  state.inventory.syringe -= 1;
  closest.sampleCollected = true;

  const sampleType: 'living' | 'undead' =
    closest.type === 'LIVING_INFECTED' ? 'living' : 'undead';

  if (sampleType === 'living') {
    state.inventory.blood_sample_living += 1;
    state.phase2Hooks.research.bloodSamples.living += 1;
  } else {
    state.inventory.blood_sample_undead += 1;
    state.phase2Hooks.research.bloodSamples.undead += 1;
  }

  const totalLiving = state.phase2Hooks.research.bloodSamples.living;
  const totalUndead = state.phase2Hooks.research.bloodSamples.undead;
  state.phase2Hooks.bloodSamplesCollected = totalLiving + totalUndead;

  bus.emit('research:sampleCollected', {
    sampleType,
    vampireId: closest.id,
    totalLiving,
    totalUndead
  });

  logNarrative(
    state,
    bus,
    sampleType === 'living'
      ? `Amostra de sangue de Vivo Infectado coletada (${closest.name}).`
      : `Amostra de sangue de Morto-Vivo coletada (${closest.name}).`,
    'info'
  );

  syncCampaignAct(state, bus);
  return { collected: true, sampleType, vampireId: closest.id };
}

export function getNextMicroscopeStage(state: GameState): MicroscopeStageConfig | null {
  const nextIndex = state.phase2Hooks.research.analyzedStages;
  if (nextIndex < 0 || nextIndex >= MICROSCOPE_STAGES.length) {
    return null;
  }
  return MICROSCOPE_STAGES[nextIndex];
}

export function canUseMicroscope(state: GameState): MicroscopeCheckResult {
  const research = state.phase2Hooks.research;
  const owned = research.microscopeOwned || state.phase2Hooks.microscopeUnlocked;
  if (!owned) {
    return {
      ok: false,
      code: 'NO_MICROSCOPE',
      reason: 'Você precisa encontrar um microscópio na Loja Sears antes de analisar amostras.',
      nextStage: null
    };
  }

  const booksCount = Math.max(research.medicalBooks, state.inventory.medical_book);
  research.medicalBooks = booksCount;
  if (booksCount < MEDICAL_BOOKS_REQUIRED) {
    return {
      ok: false,
      code: 'NO_BOOKS',
      reason: `São necessários ${MEDICAL_BOOKS_REQUIRED} livros médicos da Biblioteca (${booksCount}/${MEDICAL_BOOKS_REQUIRED}).`,
      nextStage: null
    };
  }

  if (state.time.weather === 'DUST_STORM' && !state.house.dustShelterBuilt) {
    return {
      ok: false,
      code: 'DUST_STORM',
      reason: 'A tempestade de poeira contamina as lâminas! Construa o Abrigo contra Poeira na bancada.',
      nextStage: null
    };
  }

  const nextStage = getNextMicroscopeStage(state);
  if (!nextStage || research.bacillusDiscovered) {
    return {
      ok: false,
      code: 'ALREADY_COMPLETE',
      reason: 'Pesquisa concluída: o bacilo vampiris já foi isolado e identificado.',
      nextStage: null
    };
  }

  const available =
    nextStage.sampleType === 'living'
      ? Math.max(research.bloodSamples.living, state.inventory.blood_sample_living)
      : Math.max(research.bloodSamples.undead, state.inventory.blood_sample_undead);

  if (available <= 0) {
    return {
      ok: false,
      code: 'NO_SAMPLES',
      reason:
        nextStage.sampleType === 'living'
          ? 'Colete ao menos 1 amostra de sangue de Vivo Infectado com a seringa.'
          : 'Colete ao menos 1 amostra de sangue de Morto-Vivo com a seringa.',
      nextStage
    };
  }

  return { ok: true, nextStage };
}

export function evaluateMicroscopeAlignment(
  stage: MicroscopeStageConfig,
  focus: number,
  light: number
): MicroscopeAlignmentResult {
  const f = clamp01(focus);
  const l = clamp01(light);

  const focusDist = distanceToInterval(f, stage.focusMin, stage.focusMax);
  const lightDist = distanceToInterval(l, stage.lightMin, stage.lightMax);
  const inFocus = focusDist === 0;
  const inLight = lightDist === 0;
  const clarity = clamp01(1 - (focusDist + lightDist) * 2.5);

  return {
    inFocus,
    inLight,
    aligned: inFocus && inLight,
    clarity
  };
}

/**
 * Runs one microscope calibration/analysis attempt for the current stage (1..3).
 */
export function analyzeMicroscopeSample(
  state: GameState,
  focus: number,
  light: number,
  bus: TypedEventBus
): MicroscopeAnalysisResult {
  const check = canUseMicroscope(state);
  if (!check.ok || !check.nextStage) {
    const stageNum = state.phase2Hooks.research.analyzedStages;
    const msg = check.reason ?? 'Não é possível usar o microscópio agora.';
    bus.emit('research:analysisResult', {
      stage: stageNum,
      success: false,
      bacillusDiscovered: state.phase2Hooks.research.bacillusDiscovered,
      sampleType: check.nextStage?.sampleType ?? 'undead',
      message: msg
    });
    logNarrative(state, bus, msg, 'warning');
    return {
      success: false,
      stage: stageNum,
      bacillusDiscovered: state.phase2Hooks.research.bacillusDiscovered,
      clarity: 0,
      message: msg
    };
  }

  const stage = check.nextStage;
  const evalResult = evaluateMicroscopeAlignment(stage, focus, light);

  if (!evalResult.aligned) {
    const hints: string[] = [];
    if (!evalResult.inFocus) {
      hints.push(focus < stage.focusMin ? 'aumente o foco' : 'reduza o foco');
    }
    if (!evalResult.inLight) {
      hints.push(light < stage.lightMin ? 'abra mais a luz do diafragma' : 'reduza a luz do diafragma');
    }
    const msg = `Lâmina turva (${Math.round(evalResult.clarity * 100)}% nitidez): ${hints.join(' e ')}.`;
    bus.emit('research:analysisResult', {
      stage: stage.stage,
      success: false,
      bacillusDiscovered: false,
      sampleType: stage.sampleType,
      message: msg
    });
    return {
      success: false,
      stage: stage.stage,
      bacillusDiscovered: false,
      clarity: evalResult.clarity,
      message: msg
    };
  }

  const research = state.phase2Hooks.research;
  research.analyzedStages = stage.stage;
  state.survival.sanity = clampStat(state.survival.sanity + 8);

  if (stage.stage >= MICROSCOPE_TOTAL_STAGES) {
    research.analyzed = true;
    research.bacillusDiscovered = true;
    state.phase2Hooks.bacillusDiscovered = true;
    state.survival.sanity = clampStat(state.survival.sanity + 15);
  }

  bus.emit('research:analysisResult', {
    stage: stage.stage,
    success: true,
    bacillusDiscovered: research.bacillusDiscovered,
    sampleType: stage.sampleType,
    message: stage.finding
  });
  emitSurvivalChanged(state, bus);
  logNarrative(state, bus, stage.finding, 'info');
  syncCampaignAct(state, bus);

  return {
    success: true,
    stage: stage.stage,
    bacillusDiscovered: research.bacillusDiscovered,
    clarity: 1,
    message: stage.finding
  };
}
