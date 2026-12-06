import { MAX_STAT, formatClock } from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, NarrativeSeverity } from '../core/types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampStat(value: number): number {
  return clamp(value, 0, MAX_STAT);
}

export function logNarrative(
  state: GameState,
  bus: TypedEventBus,
  text: string,
  severity: NarrativeSeverity = 'info'
): void {
  bus.emit('narrative:log', {
    text,
    severity,
    timestamp: formatClock(state.time.timeOfDayMinutes)
  });
}

export function emitSurvivalChanged(state: GameState, bus: TypedEventBus): void {
  const { hp, sanity, hunger, thirst, stamina } = state.survival;
  bus.emit('survival:changed', { hp, sanity, hunger, thirst, stamina });
}
