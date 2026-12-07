import {
  DAWN_MINUTE,
  DAY_MINUTE,
  DUSK_MINUTE,
  GAME_MINUTES_PER_REAL_SECOND,
  GREENHOUSE_MAX_PLANTS,
  HANGOVER_ACCURACY_MULT,
  HANGOVER_DOSE_THRESHOLD,
  HANGOVER_SPEED_MULT,
  HANGOVER_WAKE_MINUTE,
  MAX_STAT,
  MINUTES_PER_DAY,
  NIGHT_MINUTE,
  WATCH_MAX_MINUTES
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { DayPhase, GameState, WeatherType, WindowDefense } from '../core/types';
import { syncCampaignAct, triggerLegendEnding } from './CampaignSystem';
import { advanceDogDay, spawnDogIfReady } from './DogSystem';
import { updateHouseSystems } from './HouseDefenseSystem';
import { spawnRuthIfReady } from './RuthSystem';
import { emitSurvivalChanged, logNarrative } from './systemHelpers';

const WEATHER_LABELS: Record<WeatherType, string> = {
  CLEAR: 'Céu Limpo',
  OVERCAST: 'Nublado',
  DUST_STORM: 'Tempestade de Poeira'
};

const PHASE_NARRATIVES: Record<DayPhase, { text: string; severity: 'info' | 'warning' }> = {
  DAWN: {
    text: 'Amanhece na Rua Cimarron. Os vampiros recuam para a escuridão.',
    severity: 'info'
  },
  DAY: {
    text: 'O sol está alto sobre Compton. Hora de fortificar a casa e buscar suprimentos.',
    severity: 'info'
  },
  DUSK: {
    text: 'O sol está se pondo! Tranque a porta com a barra de ferro antes das 18:20.',
    severity: 'warning'
  },
  NIGHT: {
    text: 'Anoiteceu. Ben Cortman e os infectados cercam a Rua Cimarron.',
    severity: 'warning'
  }
};

function normalizeMinutes(minutes: number): number {
  return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

export function getPhaseForMinute(minutes: number): DayPhase {
  const m = normalizeMinutes(minutes);
  if (m >= DAWN_MINUTE && m < DAY_MINUTE) return 'DAWN';
  if (m >= DAY_MINUTE && m < DUSK_MINUTE) return 'DAY';
  if (m >= DUSK_MINUTE && m < NIGHT_MINUTE) return 'DUSK';
  return 'NIGHT';
}

export function isDaylightForMinute(minutes: number): boolean {
  const m = normalizeMinutes(minutes);
  return m >= DAWN_MINUTE && m < NIGHT_MINUTE;
}

/**
 * Deterministic daily weather cycle:
 * - Every 4th day (day % 4 === 0): DUST_STORM
 * - Early / even non-storm days (day % 2 === 0): OVERCAST (hides sun indicator)
 * - Otherwise: CLEAR
 */
export function getWeatherForDay(day: number): WeatherType {
  if (day > 0 && day % 4 === 0) return 'DUST_STORM';
  if (day > 0 && day % 2 === 0) return 'OVERCAST';
  return 'CLEAR';
}

function advanceWatch(state: GameState, deltaMinutes: number, prevTimeOfDay: number, bus: TypedEventBus): void {
  if (state.time.watchStopped || deltaMinutes <= 0) return;

  const prevRemaining = state.time.watchWoundMinutesRemaining;
  const nextRemaining = Math.max(0, prevRemaining - deltaMinutes);
  state.time.watchWoundMinutesRemaining = nextRemaining;

  if (nextRemaining <= 0) {
    const frozenAtMinutes = normalizeMinutes(prevTimeOfDay + Math.max(0, prevRemaining));
    state.time.watchStopped = true;
    state.time.watchDisplayMinutes = frozenAtMinutes;
    // Intentionally silent (no narrative:log) per book Ch. 4-5.
    bus.emit('time:watchStopped', { frozenAtMinutes });
  } else {
    state.time.watchDisplayMinutes = state.time.timeOfDayMinutes;
  }
}

function applyNewDayWorldUpdates(state: GameState, bus: TypedEventBus): void {
  const windows = Object.values(state.house.windows) as WindowDefense[];
  for (const win of windows) {
    if (win.garlicFreshnessDays > 0) {
      win.garlicFreshnessDays = Math.max(0, win.garlicFreshnessDays - 1);
      if (win.garlicFreshnessDays === 0) {
        bus.emit('house:garlicFaded', { windowId: win.id });
        logNarrative(state, bus, `O alho de ${win.label} murchou e perdeu o efeito!`, 'warning');
      }
    }
  }

  state.house.garlicPlantsReady = Math.min(GREENHOUSE_MAX_PLANTS, state.house.garlicPlantsReady + 2);
  state.phase2Hooks.lootedLocationsToday = [];
  syncCampaignAct(state, bus);
  advanceDogDay(state, bus);
  spawnRuthIfReady(state, bus);
}

/**
 * Advances simulation clock, phase transitions, day rollovers, and wristwatch state.
 */
export function updateTimeWeather(state: GameState, dtSeconds: number, bus: TypedEventBus): void {
  if (!state.survival.alive || state.paused || dtSeconds <= 0) return;

  const deltaMinutes = dtSeconds * GAME_MINUTES_PER_REAL_SECOND;
  const prevTimeOfDay = state.time.timeOfDayMinutes;
  const prevPhase = state.time.phase;

  const rawMinutes = prevTimeOfDay + deltaMinutes;
  const daysPassed = Math.floor(rawMinutes / MINUTES_PER_DAY);
  state.time.timeOfDayMinutes = normalizeMinutes(rawMinutes);

  if (daysPassed > 0) {
    for (let i = 0; i < daysPassed; i++) {
      state.time.day += 1;
      state.time.weather = getWeatherForDay(state.time.day);
      applyNewDayWorldUpdates(state, bus);
      bus.emit('time:dayStarted', {
        day: state.time.day,
        weather: state.time.weather,
        hangover: state.survival.hangoverActive
      });
    }
  }

  advanceWatch(state, deltaMinutes, prevTimeOfDay, bus);

  const newPhase = getPhaseForMinute(state.time.timeOfDayMinutes);
  state.time.phase = newPhase;
  state.time.isDaylight = isDaylightForMinute(state.time.timeOfDayMinutes);

  if (prevPhase === 'NIGHT' && newPhase === 'DAWN') {
    const hasHangover = state.survival.whiskeyDosesTonight > HANGOVER_DOSE_THRESHOLD;
    state.survival.whiskeyDosesTonight = 0;
    state.survival.hangoverActive = hasHangover;
    state.survival.accuracyMultiplier = hasHangover ? HANGOVER_ACCURACY_MULT : 1;
    state.survival.moveSpeedMultiplier = hasHangover ? HANGOVER_SPEED_MULT : 1;
    if (hasHangover) {
      bus.emit('survival:hangoverTriggered', { wakeMinute: Math.floor(state.time.timeOfDayMinutes) });
    }
    if (
      state.phase2Hooks.ruth.finalSiegeActive &&
      state.vampires.some((v) => v.id.startsWith('vamp-society-'))
    ) {
      state.phase2Hooks.ruth.siegeSurvivedDawn = true;
      triggerLegendEnding(state, bus);
    }
    emitSurvivalChanged(state, bus);
  }

  if (state.time.isDaylight) {
    spawnDogIfReady(state, bus);
    spawnRuthIfReady(state, bus);
  }

  if (newPhase !== prevPhase) {
    bus.emit('time:phaseChanged', {
      phase: newPhase,
      day: state.time.day,
      isDaylight: state.time.isDaylight
    });
    const entry = PHASE_NARRATIVES[newPhase];
    logNarrative(state, bus, entry.text, entry.severity);
  }
}

/**
 * Winds the wristwatch back to 24h and resyncs the display to real time.
 */
export function windWatch(state: GameState, bus: TypedEventBus): void {
  state.time.watchWoundMinutesRemaining = WATCH_MAX_MINUTES;
  state.time.watchStopped = false;
  state.time.watchDisplayMinutes = state.time.timeOfDayMinutes;
  bus.emit('time:watchWound', { displayMinutes: state.time.watchDisplayMinutes });
  logNarrative(state, bus, 'Você deu corda no relógio de pulso. Ponteiros sincronizados.', 'info');
}

/**
 * Sleeps until dawn (05:30) or 10:00 if hungover, advancing the day if the house is safe.
 */
export function sleepUntilDawn(state: GameState, isHouseSafe: boolean, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;

  if (state.time.phase !== 'NIGHT') {
    logNarrative(
      state,
      bus,
      'Ainda não anoiteceu. Aproveite a luz do dia — só é seguro dormir à noite (após 18:20).',
      'info'
    );
    return false;
  }

  if (state.phase2Hooks.ruth.finalSiegeActive) {
    logNarrative(
      state,
      bus,
      'A Nova Sociedade cercou a Rua Cimarron! Você não pode dormir durante o cerco final — resista até o amanhecer.',
      'danger'
    );
    return false;
  }

  if (!isHouseSafe) {
    logNarrative(
      state,
      bus,
      'A casa não está segura para dormir! Tranque a barra da porta da frente e da porta dos fundos, feche a garagem e repare todas as janelas violadas.',
      'warning'
    );
    return false;
  }

  const prevMinutes = state.time.timeOfDayMinutes;
  const prevPhase = state.time.phase;

  const hasHangover = state.survival.whiskeyDosesTonight > HANGOVER_DOSE_THRESHOLD;
  const wakeMinute = hasHangover ? HANGOVER_WAKE_MINUTE : DAWN_MINUTE;

  const sleepMinutes = ((wakeMinute - prevMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY) || MINUTES_PER_DAY;
  const crossedMidnight = wakeMinute <= prevMinutes;

  if (crossedMidnight) {
    state.time.day += 1;
    state.time.weather = getWeatherForDay(state.time.day);
  }
  state.time.timeOfDayMinutes = wakeMinute;
  state.time.phase = getPhaseForMinute(wakeMinute);
  state.time.isDaylight = isDaylightForMinute(wakeMinute);

  advanceWatch(state, sleepMinutes, prevMinutes, bus);
  updateHouseSystems(state, sleepMinutes / GAME_MINUTES_PER_REAL_SECOND, bus);

  state.survival.whiskeyDosesTonight = 0;
  state.survival.hangoverActive = hasHangover;
  state.survival.accuracyMultiplier = hasHangover ? HANGOVER_ACCURACY_MULT : 1;
  state.survival.moveSpeedMultiplier = hasHangover ? HANGOVER_SPEED_MULT : 1;
  state.survival.stamina = MAX_STAT;

  if (crossedMidnight) {
    applyNewDayWorldUpdates(state, bus);
  }

  // Night siege retreats into daytime shelters before sunrise/morning wake
  for (const v of state.vampires) {
    if (v.state === 'DEAD') continue;
    v.pos.x = v.homePos.x;
    v.pos.y = v.homePos.y;
    v.state = 'COMA_DAY';
    v.sunExposureTimer = 0;
    v.stunTimer = 0;
    v.isDragged = false;
    v.isInsideHouse = false;
  }
  state.survival.draggingVampireId = null;

  if (state.time.phase !== prevPhase) {
    bus.emit('time:phaseChanged', {
      phase: state.time.phase,
      day: state.time.day,
      isDaylight: state.time.isDaylight
    });
  }

  bus.emit('time:dayStarted', {
    day: state.time.day,
    weather: state.time.weather,
    hangover: hasHangover
  });

  if (hasHangover) {
    bus.emit('survival:hangoverTriggered', { wakeMinute });
    logNarrative(
      state,
      bus,
      `Dia ${state.time.day} (10:00) — Ressaca pesada do uísque! Você perdeu horas de sol, mira instável e passos lentos.`,
      'warning'
    );
  } else {
    logNarrative(
      state,
      bus,
      `Dia ${state.time.day} amanheceu (${WEATHER_LABELS[state.time.weather]}).`,
      'info'
    );
  }

  emitSurvivalChanged(state, bus);
  return true;
}
