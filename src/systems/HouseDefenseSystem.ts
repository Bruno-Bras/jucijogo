import {
  BACK_DOOR_MAX_HEALTH,
  FREEZER_SPOIL_HOURS,
  GAME_MINUTES_PER_REAL_SECOND,
  GARLIC_MAX_DAYS,
  GENERATOR_FUEL_PER_GAME_HOUR,
  GENERATOR_MAX_FUEL,
  GENERATOR_MAX_HEALTH,
  WINDOW_MAX_HEALTH
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, WindowId } from '../core/types';
import { emitSurvivalChanged, logNarrative } from './systemHelpers';

const REFUEL_AMOUNT = 50;
const DISPOSE_CORPSE_STAMINA_COST = 10;

function emitGeneratorChanged(state: GameState, bus: TypedEventBus): void {
  bus.emit('house:generatorStateChanged', {
    running: state.house.generatorRunning,
    fuel: state.house.generatorFuel,
    health: state.house.generatorHealth
  });
}

function shutdownPower(state: GameState, bus: TypedEventBus): void {
  state.house.generatorRunning = false;
  state.house.freezerPowered = false;
  if (state.house.turntablePlaying) {
    state.house.turntablePlaying = false;
    bus.emit('house:turntableToggled', { playing: false });
  }
  emitGeneratorChanged(state, bus);
}

/**
 * Repairs a window plywood board to full health (100) using 1 wood_plank.
 */
export function repairWindow(state: GameState, windowId: WindowId, bus: TypedEventBus): boolean {
  const win = state.house.windows[windowId];
  if (!win) return false;

  if (win.woodHealth >= WINDOW_MAX_HEALTH && !win.breached) {
    logNarrative(state, bus, `${win.label} já está com o tapume intacto.`, 'info');
    return false;
  }

  if (state.inventory.wood_plank <= 0) {
    logNarrative(state, bus, 'Sem tábuas de madeira para reparar a janela.', 'warning');
    return false;
  }

  state.inventory.wood_plank -= 1;
  win.woodHealth = WINDOW_MAX_HEALTH;
  win.breached = false;
  logNarrative(state, bus, `Tapume de ${win.label} reforçado (100%).`, 'info');
  return true;
}

/**
 * Hangs a fresh garlic necklace (3 days potency) on a window using 1 garlic_necklace.
 */
export function hangGarlicOnWindow(state: GameState, windowId: WindowId, bus: TypedEventBus): boolean {
  const win = state.house.windows[windowId];
  if (!win) return false;

  if (state.inventory.garlic_necklace <= 0) {
    logNarrative(state, bus, 'Você não tem colares de alho prontos. Prepare na pia!', 'warning');
    return false;
  }

  state.inventory.garlic_necklace -= 1;
  win.garlicFreshnessDays = GARLIC_MAX_DAYS;
  logNarrative(state, bus, `Colar de alho pendurado em ${win.label} (3 dias de proteção).`, 'info');
  return true;
}

/**
 * Damages a window's plywood board and marks it breached if health reaches 0.
 */
export function damageWindow(
  state: GameState,
  windowId: WindowId,
  amount: number,
  source: 'rock' | 'claw',
  bus: TypedEventBus
): void {
  const win = state.house.windows[windowId];
  if (!win || amount <= 0) return;

  const wasBreached = win.breached;
  win.woodHealth = Math.max(0, win.woodHealth - amount);
  bus.emit('house:windowDamaged', {
    windowId,
    woodHealth: win.woodHealth,
    source
  });

  if (win.woodHealth <= 0 && !wasBreached) {
    win.breached = true;
    bus.emit('house:windowBreached', { windowId });
    logNarrative(state, bus, `ALERTA! O tapume de ${win.label} foi quebrado!`, 'danger');
  }
}

/**
 * Shatters the cracked front-door mirror on first front attack (faithful to Ch. 1).
 */
export function breakMirror(state: GameState, bus: TypedEventBus): void {
  if (!state.house.mirrorIntact) return;
  state.house.mirrorIntact = false;
  bus.emit('house:mirrorBroken', {});
  logNarrative(state, bus, 'O espelho na porta da frente se estilhaçou com o impacto!', 'warning');
}

export function toggleDoorBar(state: GameState, bus: TypedEventBus): boolean {
  state.house.doorBarred = !state.house.doorBarred;
  bus.emit('house:doorToggled', { barred: state.house.doorBarred, door: 'front' });
  logNarrative(
    state,
    bus,
    state.house.doorBarred
      ? 'Barra de ferro trancada na porta da frente.'
      : 'Barra de ferro removida da porta da frente.',
    'info'
  );
  return state.house.doorBarred;
}

export function toggleBackDoorBar(state: GameState, bus: TypedEventBus): boolean {
  state.house.backDoorBarred = !state.house.backDoorBarred;
  bus.emit('house:doorToggled', { barred: state.house.backDoorBarred, door: 'back' });
  logNarrative(
    state,
    bus,
    state.house.backDoorBarred
      ? 'Porta dos fundos (oficina/estufa) trancada com barra de ferro.'
      : 'Porta dos fundos destrancada. Lembre-se de trancá-la antes do anoitecer!',
    state.house.backDoorBarred ? 'info' : 'warning'
  );
  return state.house.backDoorBarred;
}

export function repairBackDoor(state: GameState, bus: TypedEventBus): boolean {
  if (state.house.backDoorHealth >= BACK_DOOR_MAX_HEALTH) {
    logNarrative(state, bus, 'A porta dos fundos já está reforçada.', 'info');
    return false;
  }
  if (state.inventory.wood_plank <= 0) {
    logNarrative(state, bus, 'Sem tábuas de madeira para reparar a porta dos fundos.', 'warning');
    return false;
  }
  state.inventory.wood_plank -= 1;
  state.house.backDoorHealth = BACK_DOOR_MAX_HEALTH;
  logNarrative(state, bus, 'Porta dos fundos reforçada (100%).', 'info');
  return true;
}

export function damageBackDoor(state: GameState, amount: number, bus: TypedEventBus): void {
  if (amount <= 0) return;
  const wasBroken = state.house.backDoorHealth <= 0;
  state.house.backDoorHealth = Math.max(0, state.house.backDoorHealth - amount);
  const breached = state.house.backDoorHealth <= 0;
  bus.emit('house:backDoorDamaged', {
    backDoorHealth: state.house.backDoorHealth,
    breached
  });
  if (breached && !wasBroken) {
    state.house.backDoorBarred = false;
    logNarrative(state, bus, 'ALERTA! A porta dos fundos foi arrombada!', 'danger');
  }
}

export function toggleGarageDoor(state: GameState, bus: TypedEventBus): boolean {
  state.house.garageDoorClosed = !state.house.garageDoorClosed;
  logNarrative(
    state,
    bus,
    state.house.garageDoorClosed
      ? 'Porta da garagem fechada.'
      : 'Porta da garagem aberta. O gerador está exposto!',
    state.house.garageDoorClosed ? 'info' : 'warning'
  );
  return state.house.garageDoorClosed;
}

export function toggleTurntable(state: GameState, bus: TypedEventBus): boolean {
  if (!state.house.turntablePlaying) {
    if (!state.house.generatorRunning) {
      logNarrative(state, bus, 'O toca-discos precisa do gerador ligado para funcionar.', 'warning');
      return false;
    }
    state.house.turntablePlaying = true;
    bus.emit('house:turntableToggled', { playing: true });
    logNarrative(state, bus, 'Música clássica toca na vitrola — sua mente se acalma.', 'info');
    return true;
  }

  state.house.turntablePlaying = false;
  bus.emit('house:turntableToggled', { playing: false });
  logNarrative(state, bus, 'Toca-discos desligado.', 'info');
  return true;
}

export function refuelGenerator(state: GameState, bus: TypedEventBus): boolean {
  if (state.house.generatorFuel >= GENERATOR_MAX_FUEL) {
    logNarrative(state, bus, 'O tanque do gerador já está cheio.', 'info');
    return false;
  }
  if (state.inventory.gasoline_can <= 0) {
    logNarrative(state, bus, 'Sem galões de gasolina para abastecer o gerador.', 'warning');
    return false;
  }

  state.inventory.gasoline_can -= 1;
  state.house.generatorFuel = Math.min(GENERATOR_MAX_FUEL, state.house.generatorFuel + REFUEL_AMOUNT);
  emitGeneratorChanged(state, bus);
  logNarrative(
    state,
    bus,
    `Gerador reabastecido (${Math.round(state.house.generatorFuel)}% de combustível).`,
    'info'
  );
  return true;
}

export function repairGenerator(state: GameState, bus: TypedEventBus): boolean {
  if (state.house.generatorHealth >= GENERATOR_MAX_HEALTH) {
    logNarrative(state, bus, 'O gerador não precisa de reparos.', 'info');
    return false;
  }
  if (state.inventory.wood_plank <= 0) {
    logNarrative(state, bus, 'Sem materiais (tábua/peças) para reparar o gerador.', 'warning');
    return false;
  }

  state.inventory.wood_plank -= 1;
  state.house.generatorHealth = GENERATOR_MAX_HEALTH;
  emitGeneratorChanged(state, bus);
  logNarrative(state, bus, 'Gerador reparado e pronto para operar.', 'info');
  return true;
}

export function toggleGenerator(state: GameState, bus: TypedEventBus): boolean {
  if (!state.house.generatorRunning) {
    if (state.house.generatorFuel <= 0) {
      logNarrative(state, bus, 'O gerador está sem gasolina!', 'warning');
      return false;
    }
    if (state.house.generatorHealth <= 0) {
      logNarrative(state, bus, 'O gerador está danificado e precisa de reparo!', 'warning');
      return false;
    }
    state.house.generatorRunning = true;
    state.house.freezerPowered = true;
    state.house.freezerOfflineHours = 0;
    emitGeneratorChanged(state, bus);
    logNarrative(state, bus, 'Gerador ligado. Luzes e freezer energizados.', 'info');
    return true;
  }

  shutdownPower(state, bus);
  logNarrative(state, bus, 'Gerador desligado.', 'info');
  return true;
}

/**
 * Updates generator fuel burn, forced shutdowns, freezer power, and food spoilage.
 */
export function updateHouseSystems(state: GameState, dtSeconds: number, bus: TypedEventBus): void {
  if (!state.survival.alive || state.paused || dtSeconds <= 0) return;

  const gameHours = (dtSeconds * GAME_MINUTES_PER_REAL_SECOND) / 60;
  let offlineHoursDelta = 0;

  if (state.house.generatorRunning) {
    if (state.house.generatorFuel <= 0 || state.house.generatorHealth <= 0) {
      shutdownPower(state, bus);
      offlineHoursDelta = gameHours;
      logNarrative(state, bus, 'O gerador parou e a casa ficou às escuras!', 'danger');
    } else {
      const fuelBurn = gameHours * GENERATOR_FUEL_PER_GAME_HOUR;
      if (state.house.generatorFuel <= fuelBurn) {
        const hoursWhileRunning = state.house.generatorFuel / GENERATOR_FUEL_PER_GAME_HOUR;
        offlineHoursDelta = Math.max(0, gameHours - hoursWhileRunning);
        state.house.generatorFuel = 0;
        shutdownPower(state, bus);
        logNarrative(
          state,
          bus,
          'O gerador ficou sem gasolina! Freezer e toca-discos desligaram.',
          'danger'
        );
      } else {
        state.house.generatorFuel = Math.max(0, state.house.generatorFuel - fuelBurn);
        state.house.freezerPowered = true;
        state.house.freezerOfflineHours = 0;
      }
    }
  } else {
    offlineHoursDelta = gameHours;
  }

  if (!state.house.generatorRunning && offlineHoursDelta > 0) {
    state.house.freezerPowered = false;
    if (state.house.turntablePlaying) {
      state.house.turntablePlaying = false;
      bus.emit('house:turntableToggled', { playing: false });
    }
    if (!state.house.frozenFoodSpoiled) {
      state.house.freezerOfflineHours += offlineHoursDelta;
      if (state.house.freezerOfflineHours >= FREEZER_SPOIL_HOURS) {
        state.house.frozenFoodSpoiled = true;
        bus.emit('house:foodSpoiled', {});
        logNarrative(
          state,
          bus,
          'Sem energia há 24 horas, as costeletas congeladas estragaram!',
          'warning'
        );
      }
    }
  }
}

export function harvestGreenhouse(state: GameState, bus: TypedEventBus): boolean {
  if (state.house.garlicPlantsReady <= 0) {
    logNarrative(state, bus, 'Nenhum bulbo de alho maduro na estufa ainda.', 'info');
    return false;
  }

  const count = state.house.garlicPlantsReady;
  state.inventory.garlic_bulb += count;
  state.house.garlicPlantsReady = 0;
  logNarrative(state, bus, `Você colheu ${count} bulbo(s) de alho na estufa.`, 'info');
  return true;
}

export function disposeCorpse(state: GameState, bus: TypedEventBus): boolean {
  if (state.house.corpsesOnSidewalk <= 0) {
    logNarrative(state, bus, 'A calçada está limpa de corpos.', 'info');
    return false;
  }

  state.house.corpsesOnSidewalk -= 1;
  state.survival.stamina = Math.max(0, state.survival.stamina - DISPOSE_CORPSE_STAMINA_COST);
  emitSurvivalChanged(state, bus);
  logNarrative(
    state,
    bus,
    'Você removeu um corpo da calçada para descarte no poço de fogo.',
    'info'
  );
  return true;
}

/**
 * Sleep is only safe when front door, back door, and garage door are secured,
 * all 6 windows are intact (not breached), and no living vampire is inside.
 */
export function isHouseSafeForSleep(state: GameState): boolean {
  if (state.phase2Hooks.ruth.finalSiegeActive) return false;
  if (!state.house.doorBarred || state.house.doorHealth <= 0) return false;
  if (!state.house.backDoorBarred || state.house.backDoorHealth <= 0) return false;
  if (!state.house.garageDoorClosed) return false;
  if (!Object.values(state.house.windows).every((win) => !win.breached)) return false;
  if (state.vampires.some((v) => v.state !== 'DEAD' && v.isInsideHouse)) return false;
  return true;
}
