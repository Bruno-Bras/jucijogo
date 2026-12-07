import {
  GAME_MINUTES_PER_REAL_SECOND,
  JEEP_MAX_CONDITION,
  JEEP_MAX_FUEL,
  MAX_STAT,
  NIGHT_MINUTE,
  TRAVEL_LOCATIONS,
  formatItemLabel
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, ItemId, LocationId, TravelCost } from '../core/types';
import { discoverSunAtCemetery, syncCampaignAct } from './CampaignSystem';
import { addItem } from './CraftingInventorySystem';
import { updateHouseSystems } from './HouseDefenseSystem';
import { updateTimeWeather } from './TimeWeatherSystem';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

export type TravelBlockCode =
  | 'DEAD'
  | 'PAUSED'
  | 'SAME_LOCATION'
  | 'LOW_FUEL'
  | 'BROKEN_JEEP'
  | 'AFTER_NIGHTFALL'
  | 'FINAL_SIEGE';

export interface TravelCheckResult {
  ok: boolean;
  code?: TravelBlockCode;
  reason?: string;
  cost: TravelCost;
  arrivalMinutes: number;
  wouldArriveAfterNightfall: boolean;
  emergencyOnFoot?: boolean;
}

const GAS_STATION_CANS_GIFT = 2;
const CAN_JEEP_REFUEL_AMOUNT = 40;
const CORPSE_SANITY_BASE_RECOVERY = 12;
const CORPSE_SANITY_PER_EXTRA = 4;
const CORPSE_FIRE_PIT_STAMINA_COST = 10;

export function getTravelCost(from: LocationId, to: LocationId): TravelCost {
  if (from === to) {
    return { minutes: 0, fuel: 0 };
  }
  if (from === 'CIMARRON') {
    return { ...TRAVEL_LOCATIONS[to].travelCost };
  }
  if (to === 'CIMARRON') {
    return { ...TRAVEL_LOCATIONS[from].travelCost };
  }
  const a = TRAVEL_LOCATIONS[from].travelCost;
  const b = TRAVEL_LOCATIONS[to].travelCost;
  return {
    minutes: Math.round((a.minutes + b.minutes) * 0.6),
    fuel: Math.round((a.fuel + b.fuel) * 0.6)
  };
}

export function canTravelTo(state: GameState, targetLocation: LocationId): TravelCheckResult {
  const from = state.phase2Hooks.currentLocation;
  const cost = getTravelCost(from, targetLocation);
  const arrivalMinutes = state.time.timeOfDayMinutes + cost.minutes;
  const realWouldArriveAfterNightfall =
    !state.time.isDaylight ||
    state.time.timeOfDayMinutes >= NIGHT_MINUTE ||
    arrivalMinutes >= NIGHT_MINUTE;
  // On overcast days when the wrist watch has stopped, do not leak real sunset/nightfall time.
  const hideRealClock = state.time.weather === 'OVERCAST' && state.time.watchStopped;
  const wouldArriveAfterNightfall = hideRealClock ? false : realWouldArriveAfterNightfall;

  if (!state.survival.alive) {
    return {
      ok: false,
      code: 'DEAD',
      reason: 'Robert Neville não pode viajar.',
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  if (state.paused) {
    return {
      ok: false,
      code: 'PAUSED',
      reason: 'O jogo está pausado. Feche o menu antes de viajar.',
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  if (from === targetLocation) {
    return {
      ok: false,
      code: 'SAME_LOCATION',
      reason: `Você já está em ${TRAVEL_LOCATIONS[targetLocation].name}.`,
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  if (state.phase2Hooks.ruth.finalSiegeActive) {
    return {
      ok: false,
      code: 'FINAL_SIEGE',
      reason: 'A Nova Sociedade cercou a Rua Cimarron! Não é possível fugir de jipe agora.',
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  const canReturnEmergencyOnFoot =
    from !== 'CIMARRON' &&
    targetLocation === 'CIMARRON' &&
    (state.phase2Hooks.jeep.condition <= 0 ||
      (state.phase2Hooks.jeep.fuel < cost.fuel && state.inventory.gasoline_can <= 0));

  if (state.phase2Hooks.jeep.condition <= 0 && !canReturnEmergencyOnFoot) {
    return {
      ok: false,
      code: 'BROKEN_JEEP',
      reason: 'O Jipe Willy está avariado e precisa de reparos antes de rodar.',
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  if (state.phase2Hooks.jeep.fuel < cost.fuel) {
    if (canReturnEmergencyOnFoot) {
      const emergencyCost: TravelCost = {
        minutes: Math.round(cost.minutes * 1.8),
        fuel: Math.round(state.phase2Hooks.jeep.fuel)
      };
      return {
        ok: true,
        cost: emergencyCost,
        arrivalMinutes: state.time.timeOfDayMinutes + emergencyCost.minutes,
        wouldArriveAfterNightfall: hideRealClock
          ? false
          : !state.time.isDaylight ||
            state.time.timeOfDayMinutes >= NIGHT_MINUTE ||
            state.time.timeOfDayMinutes + emergencyCost.minutes >= NIGHT_MINUTE,
        emergencyOnFoot: true
      };
    }

    return {
      ok: false,
      code: 'LOW_FUEL',
      reason: `Combustível insuficiente no jipe (${Math.round(state.phase2Hooks.jeep.fuel)}% < ${cost.fuel}%).`,
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  // Prevent stranding Neville at a location without fuel (or spare cans) to reach Cimarron or Gas Station.
  if (targetLocation !== 'CIMARRON' && targetLocation !== 'GAS_STATION') {
    const remainingAfterTrip = state.phase2Hooks.jeep.fuel - cost.fuel;
    const potentialFuelAfterTrip =
      remainingAfterTrip + state.inventory.gasoline_can * CAN_JEEP_REFUEL_AMOUNT;
    const minEscapeFuel = Math.min(
      getTravelCost(targetLocation, 'CIMARRON').fuel,
      getTravelCost(targetLocation, 'GAS_STATION').fuel
    );
    if (potentialFuelAfterTrip < minEscapeFuel) {
      return {
        ok: false,
        code: 'LOW_FUEL',
        reason: `Combustível insuficiente para ida e volta! Restariam ${Math.round(remainingAfterTrip)}% (mínimo ${minEscapeFuel}% para retornar ou ir ao Posto).`,
        cost,
        arrivalMinutes,
        wouldArriveAfterNightfall
      };
    }
  }

  // Refuse outbound expeditions that would leave Neville stranded outside at or after 18:20
  // (unless overcast + unwound watch hides sunset cues per AGENTS §4.1).
  if (targetLocation !== 'CIMARRON' && wouldArriveAfterNightfall) {
    return {
      ok: false,
      code: 'AFTER_NIGHTFALL',
      reason: 'Tarde demais para sair! A viagem terminaria após as 18:20 — risco fatal fora de casa.',
      cost,
      arrivalMinutes,
      wouldArriveAfterNightfall
    };
  }

  return {
    ok: true,
    cost,
    arrivalMinutes,
    wouldArriveAfterNightfall
  };
}

/**
 * Travels by Willy Jeep to a Los Angeles location, advancing clock, fuel, and story triggers.
 */
export function travelTo(
  state: GameState,
  targetLocation: LocationId,
  bus: TypedEventBus
): boolean {
  const check = canTravelTo(state, targetLocation);
  if (!check.ok) {
    if (check.reason) {
      logNarrative(state, bus, check.reason, 'warning');
    }
    return false;
  }

  const from = state.phase2Hooks.currentLocation;
  const def = TRAVEL_LOCATIONS[targetLocation];
  const firstVisit = !state.phase2Hooks.visitedLocations.includes(targetLocation);

  bus.emit('travel:departed', {
    from,
    location: targetLocation,
    minutes: check.cost.minutes,
    fuel: check.cost.fuel
  });

  state.phase2Hooks.jeep.fuel = Math.max(0, state.phase2Hooks.jeep.fuel - check.cost.fuel);
  state.phase2Hooks.jeepFuel = state.phase2Hooks.jeep.fuel;
  state.phase2Hooks.currentLocation = targetLocation;
  state.phase2Hooks.jeep.location = targetLocation;
  if (state.survival.draggingVampireId) {
    state.survival.draggingVampireId = null;
    for (const v of state.vampires) {
      v.isDragged = false;
    }
  }
  if (check.emergencyOnFoot) {
    state.survival.stamina = Math.max(5, state.survival.stamina - 30);
  }

  if (firstVisit) {
    state.phase2Hooks.visitedLocations.push(targetLocation);
  }

  if (check.cost.minutes > 0) {
    const dtSeconds = check.cost.minutes / GAME_MINUTES_PER_REAL_SECOND;
    updateTimeWeather(state, dtSeconds, bus);
    updateHouseSystems(state, dtSeconds, bus);
  }

  if (check.emergencyOnFoot) {
    logNarrative(
      state,
      bus,
      'Sem combustível para voltar de jipe, você empurrou e seguiu a pé de volta à Rua Cimarron exausto!',
      'warning'
    );
  } else if (targetLocation === 'CIMARRON' && !state.time.isDaylight) {
    logNarrative(
      state,
      bus,
      'Você acelerou o jipe pela escuridão de volta à Rua Cimarron sob o olhar da horda!',
      'warning'
    );
  } else {
    logNarrative(state, bus, `Você chegou a ${def.name}.`, 'info');
  }

  if (targetLocation === 'CEMETERY') {
    discoverSunAtCemetery(state, bus);
  }

  bus.emit('travel:arrived', {
    location: targetLocation,
    minutes: check.cost.minutes,
    fuel: check.cost.fuel,
    firstVisit
  });

  syncCampaignAct(state, bus);
  return true;
}

function hashSeed(day: number, location: LocationId): number {
  let h = (day * 2654435761) >>> 0;
  for (let i = 0; i < location.length; i++) {
    h = Math.imul(h ^ location.charCodeAt(i), 16777619) >>> 0;
  }
  return h || 1;
}

function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically generates seeded scavenging loot for a given day and location.
 */
export function getSeededLocationLoot(
  day: number,
  location: LocationId
): Partial<Record<ItemId, number>> {
  const def = TRAVEL_LOCATIONS[location];
  if (!def || def.lootTable.length === 0) {
    return {};
  }

  const rng = createSeededRng(hashSeed(day, location));
  const result: Partial<Record<ItemId, number>> = {};

  for (const entry of def.lootTable) {
    const roll = rng();
    const chance = Math.min(0.95, 0.35 + entry.weight * 0.12);
    if (roll <= chance) {
      const span = entry.max - entry.min + 1;
      const qty = entry.min + Math.floor(rng() * span);
      if (qty > 0) {
        result[entry.itemId] = (result[entry.itemId] ?? 0) + qty;
      }
    }
  }

  // Guarantee at least the highest-weight item so expeditions are never completely empty
  if (Object.keys(result).length === 0) {
    const primary = def.lootTable[0];
    result[primary.itemId] = primary.min;
  }

  return result;
}

/**
 * Collects deterministic daily loot at a scavenge location and applies key campaign discoveries
 * (Microscope at Sears, Medical Books at LA Public Library).
 */
export function scavengeLocation(
  state: GameState,
  location: LocationId,
  bus: TypedEventBus
): Partial<Record<ItemId, number>> | null {
  if (!state.survival.alive) return null;
  if (state.phase2Hooks.lootedLocationsToday.includes(location)) {
    logNarrative(state, bus, `${TRAVEL_LOCATIONS[location].name} já foi vasculhado hoje.`, 'info');
    return null;
  }

  const loot = getSeededLocationLoot(state.time.day, location);

  // Guaranteed story progression loot
  if (location === 'LIBRARY' && (loot.medical_book ?? 0) < 1) {
    loot.medical_book = 1;
  }

  state.phase2Hooks.lootedLocationsToday.push(location);

  for (const [itemId, qty] of Object.entries(loot) as Array<[ItemId, number]>) {
    addItem(state.inventory, itemId, qty);
  }

  if (location === 'LIBRARY') {
    state.phase2Hooks.research.medicalBooks = state.inventory.medical_book;
  }

  if (location === 'SEARS' && !state.phase2Hooks.research.microscopeOwned) {
    state.phase2Hooks.research.microscopeOwned = true;
    state.phase2Hooks.microscopeUnlocked = true;
    logNarrative(
      state,
      bus,
      'Na Sears você encontrou um microscópio de 3 estágios! Leve-o para a bancada da oficina.',
      'info'
    );
  }

  const summary = Object.entries(loot)
    .map(([id, qty]) => `${qty}x ${formatItemLabel(id as ItemId)}`)
    .join(', ');
  logNarrative(
    state,
    bus,
    `Coleta em ${TRAVEL_LOCATIONS[location].name}: ${summary}.`,
    'info'
  );

  syncCampaignAct(state, bus);
  return loot;
}

/**
 * Refuels the jeep to full and fills up to 2 spare gasoline cans at the West Ave Gas Station (cans limited to once per day).
 */
export function refuelJeepAtGasStation(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  if (state.phase2Hooks.currentLocation !== 'GAS_STATION') {
    logNarrative(state, bus, 'Você precisa estar no Posto de Gasolina para usar as bombas.', 'warning');
    return false;
  }

  const jeep = state.phase2Hooks.jeep;
  const neededTankFuel = jeep.fuel < JEEP_MAX_FUEL;
  const cansAvailableToday = jeep.lastGasPumpDay !== state.time.day;

  if (!neededTankFuel && !cansAvailableToday) {
    logNarrative(
      state,
      bus,
      'O tanque do jipe já está cheio (100%) e os galões extras da bomba já foram enchidos hoje.',
      'info'
    );
    return false;
  }

  jeep.fuel = JEEP_MAX_FUEL;
  state.phase2Hooks.jeepFuel = JEEP_MAX_FUEL;

  if (cansAvailableToday) {
    jeep.lastGasPumpDay = state.time.day;
    addItem(state.inventory, 'gasoline_can', GAS_STATION_CANS_GIFT);
    logNarrative(
      state,
      bus,
      `Tanque do jipe completado (100%) e +${GAS_STATION_CANS_GIFT} galões de gasolina cheios para o gerador.`,
      'info'
    );
    return true;
  }

  logNarrative(
    state,
    bus,
    'Tanque do jipe completado (100%). Os galões extras da bomba já foram coletados hoje.',
    'info'
  );
  return true;
}

/**
 * Uses 1 gasoline_can from inventory to add fuel to the jeep.
 */
export function refuelJeepWithCan(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  if (state.phase2Hooks.jeep.fuel >= JEEP_MAX_FUEL) {
    logNarrative(state, bus, 'O tanque do jipe já está cheio.', 'info');
    return false;
  }
  if (state.inventory.gasoline_can <= 0) {
    logNarrative(state, bus, 'Sem galões de gasolina para abastecer o jipe.', 'warning');
    return false;
  }

  state.inventory.gasoline_can -= 1;
  state.phase2Hooks.jeep.fuel = Math.min(JEEP_MAX_FUEL, state.phase2Hooks.jeep.fuel + CAN_JEEP_REFUEL_AMOUNT);
  state.phase2Hooks.jeepFuel = state.phase2Hooks.jeep.fuel;
  logNarrative(
    state,
    bus,
    `Jipe abastecido com galão (${Math.round(state.phase2Hooks.jeep.fuel)}%).`,
    'info'
  );
  return true;
}

export function repairJeep(state: GameState, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;
  if (state.phase2Hooks.jeep.condition >= JEEP_MAX_CONDITION) {
    logNarrative(state, bus, 'O Jipe Willy está em perfeitas condições mecânicas.', 'info');
    return false;
  }
  if (state.inventory.wood_plank <= 0 && state.inventory.battery <= 0) {
    logNarrative(state, bus, 'Sem peças (bateria ou tábua) para reparar o jipe.', 'warning');
    return false;
  }

  if (state.inventory.battery > 0) {
    state.inventory.battery -= 1;
  } else {
    state.inventory.wood_plank -= 1;
  }

  state.phase2Hooks.jeep.condition = JEEP_MAX_CONDITION;
  logNarrative(state, bus, 'Jipe Willy reparado e pronto para rodar.', 'info');
  return true;
}

/**
 * Disposes accumulated sidewalk corpses at the Compton Fire Pit, restoring Neville's sanity.
 */
export function disposeCorpsesAtFirePit(state: GameState, bus: TypedEventBus): number {
  if (!state.survival.alive) return 0;
  const count = state.house.corpsesOnSidewalk;
  if (count <= 0) {
    logNarrative(state, bus, 'Não há corpos acumulados da calçada para descartar no Poço de Fogo.', 'info');
    return 0;
  }

  state.house.corpsesOnSidewalk = 0;
  const sanityGain = Math.min(
    24,
    CORPSE_SANITY_BASE_RECOVERY + Math.max(0, count - 1) * CORPSE_SANITY_PER_EXTRA
  );
  state.survival.sanity = clampStat(state.survival.sanity + sanityGain);
  state.survival.stamina = Math.max(0, state.survival.stamina - CORPSE_FIRE_PIT_STAMINA_COST);
  if (state.survival.sanity > MAX_STAT) {
    state.survival.sanity = MAX_STAT;
  }

  emitSurvivalChanged(state, bus);
  logNarrative(
    state,
    bus,
    `Você incinerou ${count} corpo(s) no Poço de Fogo de Compton (+${sanityGain} Sanidade).`,
    'info'
  );
  return count;
}
