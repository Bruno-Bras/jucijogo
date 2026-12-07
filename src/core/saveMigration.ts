import {
  BACK_DOOR_MAX_HEALTH,
  BACK_DOOR_POS,
  DOG_TRUST_MAX,
  JEEP_MAX_CONDITION,
  JEEP_MAX_FUEL,
  TRAVEL_LOCATIONS,
  createInitialGameState
} from './constants';
import type {
  CampaignAct,
  DogStateKind,
  EquippedTool,
  GameState,
  LocationId,
  RuthStateKind,
  WindowId
} from './types';

const VALID_LOCATIONS = new Set<string>(Object.keys(TRAVEL_LOCATIONS));
const VALID_TOOLS = new Set<EquippedTool>(['stake_hammer', 'pistol', 'repair_hammer', 'syringe']);
const VALID_DOG_STATES = new Set<DogStateKind>(['ABSENT', 'WARY', 'TRUSTING', 'SICK', 'GONE']);
const VALID_RUTH_STATES = new Set<RuthStateKind>(['ABSENT', 'MET', 'IN_HOUSE', 'REVEALED', 'GONE']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asLocationId(value: unknown, fallback: LocationId): LocationId {
  return typeof value === 'string' && VALID_LOCATIONS.has(value) ? (value as LocationId) : fallback;
}

function asCampaignAct(value: unknown, fallback: CampaignAct): CampaignAct {
  if (value === 1 || value === 2 || value === 3 || value === 4 || value === 5) {
    return value;
  }
  return fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Pure, backward-compatible migration helper for serialized GameState saves.
 * Safely upgrades v1 saves (missing back door, new items, or evolved campaign fields)
 * into a complete GameState without mutating the input.
 */
export function migrateGameState(raw: unknown): GameState {
  const fresh = createInitialGameState();
  if (!isRecord(raw)) return fresh;

  const rawTime = isRecord(raw.time) ? raw.time : null;
  const rawSurvival = isRecord(raw.survival) ? raw.survival : null;
  const rawHouse = isRecord(raw.house) ? raw.house : null;
  const rawInventory = isRecord(raw.inventory) ? raw.inventory : null;
  const rawHooks = isRecord(raw.phase2Hooks) ? raw.phase2Hooks : null;

  if (!rawTime || !rawSurvival || !rawHouse || !rawInventory) {
    return fresh;
  }

  // Merge windows defensively
  const mergedWindows = { ...fresh.house.windows };
  if (isRecord(rawHouse.windows)) {
    for (const id of Object.keys(fresh.house.windows) as WindowId[]) {
      const candidate = rawHouse.windows[id];
      if (isRecord(candidate)) {
        mergedWindows[id] = {
          ...fresh.house.windows[id],
          ...(candidate as Partial<typeof fresh.house.windows[WindowId]>),
          worldPos: isRecord(candidate.worldPos)
            ? {
                x: asFiniteNumber(candidate.worldPos.x, fresh.house.windows[id].worldPos.x),
                y: asFiniteNumber(candidate.worldPos.y, fresh.house.windows[id].worldPos.y)
              }
            : { ...fresh.house.windows[id].worldPos }
        };
      }
    }
  }

  // Merge inventory with defaults for new Milestone 3 & 4 items
  const mergedInventory = { ...fresh.inventory };
  for (const key of Object.keys(fresh.inventory) as Array<keyof typeof fresh.inventory>) {
    if (key in rawInventory) {
      mergedInventory[key] = Math.max(0, Math.floor(asFiniteNumber(rawInventory[key], fresh.inventory[key])));
    }
  }

  // Migrate evolved campaign / phase2Hooks
  const rawJeep = rawHooks && isRecord(rawHooks.jeep) ? rawHooks.jeep : null;
  const rawResearch = rawHooks && isRecord(rawHooks.research) ? rawHooks.research : null;
  const rawResearchSamples =
    rawResearch && isRecord(rawResearch.bloodSamples) ? rawResearch.bloodSamples : null;
  const rawDog = rawHooks && isRecord(rawHooks.dog) ? rawHooks.dog : null;
  const rawRuth = rawHooks && isRecord(rawHooks.ruth) ? rawHooks.ruth : null;
  const rawEnding = rawHooks && isRecord(rawHooks.ending) ? rawHooks.ending : null;

  const currentLocation = asLocationId(rawHooks?.currentLocation, fresh.phase2Hooks.currentLocation);
  const visitedSet = new Set<LocationId>(['CIMARRON']);
  if (rawHooks && Array.isArray(rawHooks.visitedLocations)) {
    for (const loc of rawHooks.visitedLocations) {
      if (typeof loc === 'string' && VALID_LOCATIONS.has(loc)) {
        visitedSet.add(loc as LocationId);
      }
    }
  }
  visitedSet.add(currentLocation);

  const lootedToday: LocationId[] = [];
  if (rawHooks && Array.isArray(rawHooks.lootedLocationsToday)) {
    for (const loc of rawHooks.lootedLocationsToday) {
      if (typeof loc === 'string' && VALID_LOCATIONS.has(loc) && !lootedToday.includes(loc as LocationId)) {
        lootedToday.push(loc as LocationId);
      }
    }
  }

  const legacyJeepFuel = rawHooks ? asFiniteNumber(rawHooks.jeepFuel, fresh.phase2Hooks.jeep.fuel) : fresh.phase2Hooks.jeep.fuel;
  // In v1 saves, jeepFuel was 0 by default because jeep wasn't implemented yet; treat untouched v1 saves as initial fuel.
  const effectiveLegacyFuel =
    rawJeep === null && legacyJeepFuel === 0 && rawHooks?.jeepUnlocked === false
      ? fresh.phase2Hooks.jeep.fuel
      : legacyJeepFuel;

  const jeepFuel = clamp(
    rawJeep ? asFiniteNumber(rawJeep.fuel, effectiveLegacyFuel) : effectiveLegacyFuel,
    0,
    JEEP_MAX_FUEL
  );
  const jeepCondition = clamp(
    rawJeep ? asFiniteNumber(rawJeep.condition, JEEP_MAX_CONDITION) : JEEP_MAX_CONDITION,
    0,
    JEEP_MAX_CONDITION
  );
  const jeepLocation = asLocationId(rawJeep?.location, currentLocation);

  const microscopeOwned = asBoolean(
    rawResearch?.microscopeOwned,
    asBoolean(rawHooks?.microscopeUnlocked, false)
  );
  const bacillusDiscovered = asBoolean(
    rawResearch?.bacillusDiscovered,
    asBoolean(rawHooks?.bacillusDiscovered, false)
  );
  const livingSamples = Math.max(
    0,
    Math.floor(
      asFiniteNumber(
        rawResearchSamples?.living,
        mergedInventory.blood_sample_living
      )
    )
  );
  const undeadSamples = Math.max(
    0,
    Math.floor(
      asFiniteNumber(
        rawResearchSamples?.undead,
        Math.max(
          mergedInventory.blood_sample_undead,
          rawResearchSamples === null ? asFiniteNumber(rawHooks?.bloodSamplesCollected, 0) : 0
        )
      )
    )
  );
  const analyzedStages = clamp(
    Math.floor(asFiniteNumber(rawResearch?.analyzedStages, bacillusDiscovered ? 3 : 0)),
    0,
    3
  );
  const analyzed = asBoolean(rawResearch?.analyzed, bacillusDiscovered || analyzedStages >= 3);
  const medicalBooks = Math.max(
    0,
    Math.floor(asFiniteNumber(rawResearch?.medicalBooks, mergedInventory.medical_book))
  );

  const dogTrust = clamp(
    rawDog
      ? asFiniteNumber(rawDog.trust, asFiniteNumber(rawHooks?.dogTrustLevel, 0))
      : asFiniteNumber(rawHooks?.dogTrustLevel, 0),
    0,
    DOG_TRUST_MAX
  );
  const legacyDogState: DogStateKind = asBoolean(rawHooks?.dogEncountered, false) ? 'WARY' : 'ABSENT';
  const dogState: DogStateKind =
    rawDog && typeof rawDog.state === 'string' && VALID_DOG_STATES.has(rawDog.state as DogStateKind)
      ? (rawDog.state as DogStateKind)
      : legacyDogState;

  const ruthState: RuthStateKind =
    rawRuth && typeof rawRuth.state === 'string' && VALID_RUTH_STATES.has(rawRuth.state as RuthStateKind)
      ? (rawRuth.state as RuthStateKind)
      : 'ABSENT';

  const endingReached = asBoolean(rawEnding?.reached, false);
  const endingKind = rawEnding?.kind === 'I_AM_LEGEND' ? 'I_AM_LEGEND' : endingReached ? 'I_AM_LEGEND' : null;
  const endingDay =
    endingReached && typeof rawEnding?.day === 'number' && Number.isFinite(rawEnding.day)
      ? rawEnding.day
      : null;

  const rawTool = rawSurvival.equippedTool;
  const equippedTool: EquippedTool =
    typeof rawTool === 'string' && VALID_TOOLS.has(rawTool as EquippedTool)
      ? (rawTool as EquippedTool)
      : fresh.survival.equippedTool;

  const vampires =
    Array.isArray(raw.vampires) && raw.vampires.length > 0
      ? raw.vampires
          .filter(isRecord)
          .map((v) => ({
            ...fresh.vampires[0],
            ...(v as Partial<GameState['vampires'][number]>),
            pos: isRecord(v.pos)
              ? { x: asFiniteNumber(v.pos.x, 0), y: asFiniteNumber(v.pos.y, 0) }
              : { ...fresh.vampires[0].pos },
            homePos: isRecord(v.homePos)
              ? { x: asFiniteNumber(v.homePos.x, 0), y: asFiniteNumber(v.homePos.y, 0) }
              : { ...fresh.vampires[0].homePos },
            isDragged: false
          }))
      : fresh.vampires;

  const currentAct = asCampaignAct(rawHooks?.currentAct, fresh.phase2Hooks.currentAct);

  return {
    ...fresh,
    time: {
      ...fresh.time,
      ...(rawTime as Partial<GameState['time']>)
    },
    survival: {
      ...fresh.survival,
      ...(rawSurvival as Partial<GameState['survival']>),
      equippedTool,
      draggingVampireId: null
    },
    house: {
      ...fresh.house,
      ...(rawHouse as Partial<GameState['house']>),
      windows: mergedWindows,
      backDoorBarred: asBoolean(rawHouse.backDoorBarred, fresh.house.backDoorBarred),
      backDoorHealth: clamp(
        asFiniteNumber(rawHouse.backDoorHealth, BACK_DOOR_MAX_HEALTH),
        0,
        BACK_DOOR_MAX_HEALTH
      ),
      doorWorldPos: isRecord(rawHouse.doorWorldPos)
        ? {
            x: asFiniteNumber(rawHouse.doorWorldPos.x, fresh.house.doorWorldPos.x),
            y: asFiniteNumber(rawHouse.doorWorldPos.y, fresh.house.doorWorldPos.y)
          }
        : { ...fresh.house.doorWorldPos },
      backDoorWorldPos: isRecord(rawHouse.backDoorWorldPos)
        ? {
            x: asFiniteNumber(rawHouse.backDoorWorldPos.x, BACK_DOOR_POS.x),
            y: asFiniteNumber(rawHouse.backDoorWorldPos.y, BACK_DOOR_POS.y)
          }
        : { ...BACK_DOOR_POS },
      generatorWorldPos: isRecord(rawHouse.generatorWorldPos)
        ? {
            x: asFiniteNumber(rawHouse.generatorWorldPos.x, fresh.house.generatorWorldPos.x),
            y: asFiniteNumber(rawHouse.generatorWorldPos.y, fresh.house.generatorWorldPos.y)
          }
        : { ...fresh.house.generatorWorldPos }
    },
    inventory: mergedInventory,
    vampires,
    phase2Hooks: {
      microscopeUnlocked: microscopeOwned,
      bacillusDiscovered,
      bloodSamplesCollected: livingSamples + undeadSamples,
      jeepFuel,
      jeepUnlocked: true,
      dogTrustLevel: dogTrust,
      dogEncountered: dogState !== 'ABSENT',
      currentAct,
      sunDiscovered: asBoolean(rawHooks?.sunDiscovered, false),
      sunTestCompleted: asBoolean(rawHooks?.sunTestCompleted, false),
      currentLocation,
      visitedLocations: [...visitedSet],
      lootedLocationsToday: lootedToday,
      jeep: {
        fuel: jeepFuel,
        condition: jeepCondition,
        location: jeepLocation,
        ...(rawJeep && typeof rawJeep.lastGasPumpDay === 'number' && Number.isFinite(rawJeep.lastGasPumpDay)
          ? { lastGasPumpDay: Math.floor(rawJeep.lastGasPumpDay) }
          : {})
      },
      research: {
        medicalBooks,
        microscopeOwned,
        bloodSamples: {
          living: livingSamples,
          undead: undeadSamples
        },
        analyzedStages,
        analyzed,
        bacillusDiscovered
      },
      dog: {
        state: dogState,
        trust: dogTrust,
        foodOnPorch: asBoolean(rawDog?.foodOnPorch, false),
        milkOnPorch: asBoolean(rawDog?.milkOnPorch, false),
        daysTrusted: Math.max(0, Math.floor(asFiniteNumber(rawDog?.daysTrusted, 0))),
        daysSick: Math.max(0, Math.floor(asFiniteNumber(rawDog?.daysSick, 0)))
      },
      ruth: {
        state: ruthState,
        garlicTested: asBoolean(rawRuth?.garlicTested, false),
        letterRead: asBoolean(rawRuth?.letterRead, false),
        finalSiegeActive: asBoolean(rawRuth?.finalSiegeActive, false),
        ...(rawRuth && typeof rawRuth.siegeStartDay === 'number' && Number.isFinite(rawRuth.siegeStartDay)
          ? { siegeStartDay: Math.max(1, Math.floor(rawRuth.siegeStartDay)) }
          : {}),
        ...(rawRuth && typeof rawRuth.siegeSurvivedDawn === 'boolean'
          ? { siegeSurvivedDawn: rawRuth.siegeSurvivedDawn }
          : {})
      },
      ending: {
        reached: endingReached,
        kind: endingKind,
        day: endingDay
      }
    },
    started: false,
    paused: false,
    daySummaryPending: asBoolean(raw.daySummaryPending, false)
  };
}
