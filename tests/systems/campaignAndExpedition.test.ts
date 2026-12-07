import { describe, expect, it } from 'vitest';
import { applyParkedJeepNightAttack, startOrStopDraggingVampire, updateVampires } from '../../src/ai';
import { hasLineOfSight, tryPlayerAttack } from '../../src/combat';
import {
  BACK_DOOR_MAX_HEALTH,
  DARK_INDOOR_ZONES,
  DOG_DAYS_BEFORE_SICK,
  DOG_DAYS_SICK_BEFORE_DEATH,
  DOG_ENTER_HOUSE_TRUST,
  DOG_SANITY_BONUS_ON_TRUST,
  FRONT_DOOR_POS,
  JEEP_MAX_FUEL,
  MICROSCOPE_STAGES,
  PLAYER_SPAWN_POS,
  RUTH_LETTER_TEXT,
  createInitialGameState,
  formatItemLabel
} from '../../src/core/constants';
import { TypedEventBus } from '../../src/core/eventBus';
import { migrateGameState } from '../../src/core/saveMigration';
import {
  advanceDogDay,
  analyzeMicroscopeSample,
  approachDogSuddenly,
  bringRuthIntoHouse,
  canTravelTo,
  canUseMicroscope,
  collectBloodSample,
  craftRecipe,
  damageBackDoor,
  disposeCorpsesAtFirePit,
  getSeededLocationLoot,
  getTravelCost,
  isHouseSafeForSleep,
  leaveFoodForDog,
  refuelJeepAtGasStation,
  repairBackDoor,
  resolveRuthFinalSiege,
  scavengeLocation,
  sleepUntilDawn,
  spawnDogIfReady,
  spawnRuthIfReady,
  testRuthWithGarlic,
  toggleBackDoorBar,
  toggleDoorBar,
  travelTo,
  updateTimeWeather
} from '../../src/systems';

describe('Save migration and back door defense', () => {
  it('migrates legacy v1 saves cleanly with defaults for Milestone 3 & 4 fields', () => {
    const legacy = {
      time: { day: 3, timeOfDayMinutes: 500, phase: 'DAY', weather: 'CLEAR', watchWoundMinutesRemaining: 1000, watchDisplayMinutes: 500, watchStopped: false, isDaylight: true },
      survival: { hp: 80, hunger: 70, thirst: 75, stamina: 90, sanity: 65, whiskeyDosesTonight: 0, hangoverActive: false, accuracyMultiplier: 1, moveSpeedMultiplier: 1, isIndoors: true, staringPeepholeSeconds: 0, equippedTool: 'pistol', draggingVampireId: null, alive: true, gameOverReason: null },
      house: {
        windows: createInitialGameState().house.windows,
        doorBarred: true,
        doorHealth: 110,
        mirrorIntact: true,
        garageDoorClosed: true,
        generatorRunning: true,
        generatorFuel: 50,
        generatorHealth: 100,
        freezerPowered: true,
        freezerOfflineHours: 0,
        frozenFoodSpoiled: false,
        turntablePlaying: false,
        soundproofingInstalled: false,
        dustShelterBuilt: false,
        garlicPlantsReady: 2,
        corpsesOnSidewalk: 1,
        doorWorldPos: { x: 344, y: 248 },
        generatorWorldPos: { x: 504, y: 168 }
      },
      inventory: {
        garlic_bulb: 1,
        garlic_necklace: 1,
        wood_plank: 2,
        stake: 2,
        pistol_ammo: 8,
        gasoline_can: 1,
        canned_food: 2,
        frozen_steak: 1,
        water_bottle: 2,
        whiskey: 1,
        bandage: 1,
        cloth_foam: 1
      },
      vampires: createInitialGameState().vampires,
      phase2Hooks: {
        microscopeUnlocked: false,
        bacillusDiscovered: false,
        bloodSamplesCollected: 1,
        jeepFuel: 0,
        jeepUnlocked: false,
        dogTrustLevel: 0,
        dogEncountered: false,
        currentAct: 2
      }
    };

    const migrated = migrateGameState(legacy);
    expect(migrated.house.backDoorBarred).toBe(true);
    expect(migrated.house.backDoorHealth).toBe(BACK_DOOR_MAX_HEALTH);
    expect(migrated.inventory.syringe).toBe(1);
    expect(migrated.inventory.milk_can).toBe(1);
    expect(migrated.phase2Hooks.currentLocation).toBe('CIMARRON');
    expect(migrated.phase2Hooks.jeep.fuel).toBeGreaterThan(0);
    expect(migrated.phase2Hooks.research.bloodSamples.undead).toBe(1);
    expect(migrated.phase2Hooks.dog.state).toBe('ABSENT');
    expect(migrated.phase2Hooks.ruth.state).toBe('ABSENT');
    expect(migrated.phase2Hooks.ending.reached).toBe(false);
  });

  it('requires back door barred and intact for sleep safety', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    toggleDoorBar(state, bus);
    expect(isHouseSafeForSleep(state)).toBe(true);

    toggleBackDoorBar(state, bus);
    expect(state.house.backDoorBarred).toBe(false);
    expect(isHouseSafeForSleep(state)).toBe(false);

    toggleBackDoorBar(state, bus);
    expect(isHouseSafeForSleep(state)).toBe(true);

    damageBackDoor(state, BACK_DOOR_MAX_HEALTH, bus);
    expect(state.house.backDoorHealth).toBe(0);
    expect(isHouseSafeForSleep(state)).toBe(false);

    expect(repairBackDoor(state, bus)).toBe(true);
    expect(state.house.backDoorHealth).toBe(BACK_DOOR_MAX_HEALTH);
  });
});

describe('TravelSystem & Campaign Act 2', () => {
  it('enforces fuel/18:20 rules, produces deterministic seeded loot, refuels at Gas Station, unlocks sun at Cemetery, and burns corpses at Fire Pit', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 600; // 10:00
    state.time.isDaylight = true;

    // Deterministic seeded loot
    expect(getSeededLocationLoot(2, 'INGLEWOOD_MARKET')).toEqual(
      getSeededLocationLoot(2, 'INGLEWOOD_MARKET')
    );

    // Refuse outbound travel that would end at or after 18:20 (1100)
    state.time.timeOfDayMinutes = 1070; // 17:50 -> Sears (45m) arrives 18:35
    const lateCheck = canTravelTo(state, 'SEARS');
    expect(lateCheck.ok).toBe(false);
    expect(lateCheck.code).toBe('AFTER_NIGHTFALL');
    expect(travelTo(state, 'SEARS', bus)).toBe(false);

    // Refuse travel while paused (without deducting fuel or changing location)
    state.time.timeOfDayMinutes = 540; // 09:00
    state.phase2Hooks.jeep.fuel = 20;
    state.paused = true;
    const pausedCheck = canTravelTo(state, 'GAS_STATION');
    expect(pausedCheck.ok).toBe(false);
    expect(pausedCheck.code).toBe('PAUSED');
    expect(travelTo(state, 'GAS_STATION', bus)).toBe(false);
    expect(state.phase2Hooks.jeep.fuel).toBe(20);
    expect(state.phase2Hooks.currentLocation).toBe('CIMARRON');
    state.paused = false;

    // Morning travel to Gas Station refuels jeep & fills cans
    const cansBefore = state.inventory.gasoline_can;
    expect(travelTo(state, 'GAS_STATION', bus)).toBe(true);
    expect(state.phase2Hooks.currentLocation).toBe('GAS_STATION');
    expect(refuelJeepAtGasStation(state, bus)).toBe(true);
    expect(state.phase2Hooks.jeep.fuel).toBe(JEEP_MAX_FUEL);
    expect(state.inventory.gasoline_can).toBe(cansBefore + 2);

    // Repeated pump use on the same day must NOT grant infinite gasoline cans
    expect(refuelJeepAtGasStation(state, bus)).toBe(false);
    expect(state.inventory.gasoline_can).toBe(cansBefore + 2);
    state.phase2Hooks.jeep.fuel = 50;
    expect(refuelJeepAtGasStation(state, bus)).toBe(true);
    expect(state.phase2Hooks.jeep.fuel).toBe(JEEP_MAX_FUEL);
    expect(state.inventory.gasoline_can).toBe(cansBefore + 2);

    // Visit Cemetery -> unlocks sunDiscovered and advances to Act 2
    expect(travelTo(state, 'CEMETERY', bus)).toBe(true);
    expect(state.phase2Hooks.sunDiscovered).toBe(true);
    expect(state.phase2Hooks.currentAct).toBe(2);

    // Fire Pit disposes sidewalk corpses and restores sanity
    state.house.corpsesOnSidewalk = 3;
    state.survival.sanity = 50;
    expect(travelTo(state, 'FIRE_PIT', bus)).toBe(true);
    const burned = disposeCorpsesAtFirePit(state, bus);
    expect(burned).toBe(3);
    expect(state.house.corpsesOnSidewalk).toBe(0);
    expect(state.survival.sanity).toBeGreaterThan(50);
  });
});

describe('ResearchSystem & Act 3', () => {
  it('collects living vs undead samples with syringe, gates on books/microscope/dust storm, and discovers bacillus vampiris', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 600;
    state.time.isDaylight = true;

    // Collect undead and living samples from COMA_DAY vampires
    state.inventory.syringe = 2;
    const undead = state.vampires.find((v) => v.type === 'UNDEAD' && v.state === 'COMA_DAY')!;
    const living = state.vampires.find((v) => v.type === 'LIVING_INFECTED' && v.state === 'COMA_DAY')!;

    const res1 = collectBloodSample(state, { x: undead.pos.x + 8, y: undead.pos.y }, bus);
    expect(res1.collected).toBe(true);
    expect(res1.sampleType).toBe('undead');

    const res2 = collectBloodSample(state, { x: living.pos.x + 8, y: living.pos.y }, bus);
    expect(res2.collected).toBe(true);
    expect(res2.sampleType).toBe('living');
    expect(state.phase2Hooks.research.bloodSamples).toEqual({ living: 1, undead: 1 });

    // Cannot analyze without microscope & books
    expect(canUseMicroscope(state).code).toBe('NO_MICROSCOPE');

    // Scavenge Sears for microscope, Library for books
    expect(travelTo(state, 'SEARS', bus)).toBe(true);
    scavengeLocation(state, 'SEARS', bus);
    expect(state.phase2Hooks.research.microscopeOwned).toBe(true);
    expect(canUseMicroscope(state).code).toBe('NO_BOOKS');

    state.inventory.medical_book = 2;
    state.phase2Hooks.research.medicalBooks = 2;

    // Dust storm blocks microscope until dustShelterBuilt is crafted
    state.time.weather = 'DUST_STORM';
    expect(canUseMicroscope(state).code).toBe('DUST_STORM');
    state.inventory.wood_plank = 4;
    state.inventory.cloth_foam = 4;
    expect(craftRecipe(state, 'craft_dust_shelter', bus)).toBe(true);
    expect(state.house.dustShelterBuilt).toBe(true);
    expect(canUseMicroscope(state).ok).toBe(true);

    // Bad alignment fails cleanly
    const miss = analyzeMicroscopeSample(state, 0.05, 0.05, bus);
    expect(miss.success).toBe(false);

    // Align all 3 stages
    for (const cfg of MICROSCOPE_STAGES) {
      const f = (cfg.focusMin + cfg.focusMax) * 0.5;
      const l = (cfg.lightMin + cfg.lightMax) * 0.5;
      const out = analyzeMicroscopeSample(state, f, l, bus);
      expect(out.success).toBe(true);
    }

    expect(state.phase2Hooks.research.bacillusDiscovered).toBe(true);
    expect(state.phase2Hooks.bacillusDiscovered).toBe(true);
    expect(state.phase2Hooks.currentAct).toBe(4);
  });
});

describe('DogSystem & RuthSystem (Acts 4 & 5)', () => {
  it('plays out the stray dog trust -> sanity bonus -> sickness -> death arc faithfully', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.time.day = 13;
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 600;
    state.time.isDaylight = true;
    state.phase2Hooks.sunDiscovered = true;
    state.phase2Hooks.research.bacillusDiscovered = true;
    state.phase2Hooks.bacillusDiscovered = true;
    state.phase2Hooks.currentAct = 4;
    state.survival.sanity = 55;

    expect(spawnDogIfReady(state, bus)).toBe(true);
    expect(state.phase2Hooks.dog.state).toBe('WARY');

    // Feed once, then scare dog with sudden sprint approach
    state.inventory.canned_food = 3;
    state.inventory.milk_can = 2;
    expect(leaveFoodForDog(state, 'canned_food', bus)).toBe(true);
    const trustAfterFood = state.phase2Hooks.dog.trust;
    expect(trustAfterFood).toBeGreaterThan(0);

    expect(approachDogSuddenly(state, true, bus)).toBe(true);
    expect(state.phase2Hooks.dog.trust).toBeLessThan(trustAfterFood);

    // Feed milk & food until trust >= DOG_ENTER_HOUSE_TRUST -> enters house + sanity bonus
    leaveFoodForDog(state, 'milk_can', bus);
    leaveFoodForDog(state, 'milk_can', bus);
    leaveFoodForDog(state, 'canned_food', bus);
    expect(state.phase2Hooks.dog.trust).toBeGreaterThanOrEqual(DOG_ENTER_HOUSE_TRUST);
    expect(state.phase2Hooks.dog.state).toBe('TRUSTING');
    expect(state.survival.sanity).toBe(55 + DOG_SANITY_BONUS_ON_TRUST);

    // Later infection drama: gets sick and dies
    for (let i = 0; i < DOG_DAYS_BEFORE_SICK; i++) {
      advanceDogDay(state, bus);
    }
    expect(state.phase2Hooks.dog.state).toBe('SICK');

    for (let i = 0; i < DOG_DAYS_SICK_BEFORE_DEATH; i++) {
      advanceDogDay(state, bus);
    }
    expect(state.phase2Hooks.dog.state).toBe('GONE');
    expect(state.phase2Hooks.currentAct).toBe(5);
  });

  it('plays out Ruth encounter -> garlic test -> letter -> final New Society siege -> I Am Legend ending', () => {
    const bus = new TypedEventBus();
    const endings: Array<{ kind: string; title: string }> = [];
    const logs: string[] = [];
    bus.on('campaign:ending', (e) => endings.push({ kind: e.kind, title: e.title }));
    bus.on('narrative:log', (e) => logs.push(e.text));

    // Jumping to Day 16 without discovering the sun & bacillus must NOT unlock Act 5 or spawn Ruth
    const prematureState = createInitialGameState();
    prematureState.time.day = 16;
    prematureState.time.phase = 'DAY';
    prematureState.time.timeOfDayMinutes = 700;
    prematureState.time.isDaylight = true;
    expect(spawnRuthIfReady(prematureState, bus)).toBe(false);
    expect(prematureState.phase2Hooks.ruth.state).toBe('ABSENT');
    expect(prematureState.phase2Hooks.currentAct).toBeLessThan(5);

    const state = createInitialGameState();
    state.time.day = 16;
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 700;
    state.time.isDaylight = true;
    state.phase2Hooks.sunDiscovered = true;
    state.phase2Hooks.research.bacillusDiscovered = true;
    state.phase2Hooks.bacillusDiscovered = true;
    state.phase2Hooks.currentAct = 5;

    expect(spawnRuthIfReady(state, bus)).toBe(true);
    expect(state.phase2Hooks.ruth.state).toBe('MET');

    expect(bringRuthIntoHouse(state, bus)).toBe(true);
    expect(state.phase2Hooks.ruth.state).toBe('IN_HOUSE');

    expect(testRuthWithGarlic(state, bus)).toBe(true);
    expect(state.phase2Hooks.ruth.state).toBe('REVEALED');
    expect(state.phase2Hooks.ruth.garlicTested).toBe(true);
    expect(state.phase2Hooks.ruth.letterRead).toBe(true);
    expect(state.phase2Hooks.ruth.finalSiegeActive).toBe(true);
    expect(logs.some((t) => t.includes(RUTH_LETTER_TEXT))).toBe(true);

    // Cannot sleep through the final siege, and resolving before raiders spawn is rejected
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1200;
    state.time.isDaylight = false;
    state.house.doorBarred = true;
    state.house.backDoorBarred = true;
    state.house.garageDoorClosed = true;
    expect(isHouseSafeForSleep(state)).toBe(false);
    expect(sleepUntilDawn(state, true, bus)).toBe(false);
    expect(resolveRuthFinalSiege(state, bus)).toBe(false);
    expect(state.phase2Hooks.ending.reached).toBe(false);

    // Dawn without New Society raiders having spawned must NOT skip the climax
    state.time.timeOfDayMinutes = 329; // 05:29 NIGHT
    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    updateTimeWeather(state, 1, bus); // crosses 05:30 DAWN
    expect(state.phase2Hooks.ending.reached).toBe(false);

    // Final night siege spawns LIVING_INFECTED New Society attackers
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1200;
    state.time.isDaylight = false;
    updateVampires(state, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    const siegeAttackers = state.vampires.filter((v) => v.id.startsWith('vamp-society-d16-'));
    expect(siegeAttackers.length).toBe(4);
    expect(siegeAttackers.every((v) => v.type === 'LIVING_INFECTED')).toBe(true);

    // Cannot resolve siege while New Society attackers are still alive (even if daylight/dusk without surviving night)
    expect(resolveRuthFinalSiege(state, bus)).toBe(false);
    expect(state.phase2Hooks.ending.reached).toBe(false);
    state.time.phase = 'DUSK';
    state.time.isDaylight = true;
    expect(resolveRuthFinalSiege(state, bus)).toBe(false);
    expect(state.phase2Hooks.ending.reached).toBe(false);

    // Surviving the active final siege until dawn triggers "Eu Sou a Lenda" ending
    state.time.timeOfDayMinutes = 329;
    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    updateTimeWeather(state, 1, bus);
    expect(state.phase2Hooks.ending.reached).toBe(true);
    expect(state.phase2Hooks.ending.kind).toBe('I_AM_LEGEND');
    expect(endings).toEqual([{ kind: 'I_AM_LEGEND', title: 'Eu Sou a Lenda' }]);

    // Alternatively, defeating all New Society raiders at night allows resolveRuthFinalSiege
    const defeatState = createInitialGameState();
    defeatState.time.day = 16;
    defeatState.time.phase = 'NIGHT';
    defeatState.time.timeOfDayMinutes = 1200;
    defeatState.time.isDaylight = false;
    defeatState.phase2Hooks.currentAct = 5;
    defeatState.phase2Hooks.ruth.state = 'REVEALED';
    defeatState.phase2Hooks.ruth.finalSiegeActive = true;
    updateVampires(defeatState, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    for (const r of defeatState.vampires.filter((v) => v.id.startsWith('vamp-society-'))) {
      r.state = 'DEAD';
    }
    expect(resolveRuthFinalSiege(defeatState, bus)).toBe(true);
    expect(defeatState.phase2Hooks.ending.reached).toBe(true);
  });

  it('supports optional wallRectsOverride in LOS, combat, blood sampling, and dragging for ScavengeScene', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.phase2Hooks.sunDiscovered = true;
    state.inventory.syringe = 1;

    // Position across Cimarron house wall (row 6), which would normally block LOS
    const playerPos = { x: 18 * 16, y: 5.5 * 16 };
    const vamp = state.vampires[0];
    vamp.state = 'COMA_DAY';
    vamp.pos = { x: 18 * 16, y: 7.5 * 16 };

    expect(hasLineOfSight(playerPos, vamp.pos, state)).toBe(false);
    expect(hasLineOfSight(playerPos, vamp.pos, state, false, [])).toBe(true);

    const sample = collectBloodSample(state, playerPos, bus, []);
    expect(sample.collected).toBe(true);

    expect(startOrStopDraggingVampire(state, playerPos, bus, [])).toBe(true);
    expect(startOrStopDraggingVampire(state, playerPos, bus, [])).toBe(true);

    state.survival.equippedTool = 'pistol';
    state.inventory.pistol_ammo = 2;
    const shot = tryPlayerAttack(state, playerPos, { x: 0, y: 1 }, DARK_INDOOR_ZONES, bus, []);
    expect(shot.hit).toBe(true);
  });

  it('formats scavenge loot logs with Portuguese display names instead of raw ItemIds', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.started = true;
    const logs: string[] = [];
    bus.on('narrative:log', (e) => logs.push(e.text));

    const loot = scavengeLocation(state, 'SEARS', bus);
    expect(loot).not.toBeNull();
    const lootLog = logs.find((t) => t.startsWith('Coleta em Loja Sears:'));
    expect(lootLog).toBeDefined();
    for (const key of Object.keys(loot ?? {})) {
      expect(lootLog).not.toContain(key);
      expect(lootLog).toContain(formatItemLabel(key as keyof typeof state.inventory));
    }
  });

  it('prevents outbound fuel softlocks, calculates origin-aware cost, and allows emergency return on foot', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.started = true;
    state.time.timeOfDayMinutes = 480; // 08:00
    state.inventory.gasoline_can = 0;

    // 25% fuel is enough to reach LIBRARY (20%), leaving 5% — which would strand Neville because LIBRARY has no gas.
    state.phase2Hooks.jeep.fuel = 25;
    state.phase2Hooks.jeepFuel = 25;
    const outboundBlocked = canTravelTo(state, 'LIBRARY');
    expect(outboundBlocked.ok).toBe(false);
    expect(outboundBlocked.code).toBe('LOW_FUEL');

    // Origin-aware cost from LIBRARY to GAS_STATION is 16% (NOT 6% from CIMARRON)
    expect(getTravelCost('LIBRARY', 'GAS_STATION')).toEqual({ minutes: 48, fuel: 16 });

    // If a save already stranded Neville at LIBRARY with 5% fuel and 0 cans, emergency return to CIMARRON works
    state.phase2Hooks.currentLocation = 'LIBRARY';
    state.phase2Hooks.jeep.location = 'LIBRARY';
    state.phase2Hooks.jeep.fuel = 5;
    state.phase2Hooks.jeepFuel = 5;
    const rescueCheck = canTravelTo(state, 'CIMARRON');
    expect(rescueCheck.ok).toBe(true);
    expect(rescueCheck.emergencyOnFoot).toBe(true);
    expect(travelTo(state, 'CIMARRON', bus)).toBe(true);
    expect(state.phase2Hooks.currentLocation).toBe('CIMARRON');
    expect(state.phase2Hooks.jeep.fuel).toBe(0);
  });

  it('keeps parked Jeep vulnerable at night and continues Cimarron night siege when away on expedition', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.started = true;
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1160;
    state.time.isDaylight = false;

    const attacker = state.vampires[0];
    attacker.state = 'STALKING';
    attacker.actionCooldown = 0;
    attacker.pos = { x: 200, y: 200 };

    // Fast-moving Jeep does NOT take parked damage; parked/slow Jeep DOES
    expect(applyParkedJeepNightAttack(state, attacker, { x: 210, y: 200 }, 60, bus)).toBe(false);
    const hpBefore = state.survival.hp;
    const condBefore = state.phase2Hooks.jeep.condition;
    expect(applyParkedJeepNightAttack(state, attacker, { x: 210, y: 200 }, 0, bus)).toBe(true);
    expect(state.survival.hp).toBeLessThan(hpBefore);
    expect(state.phase2Hooks.jeep.condition).toBeLessThan(condBefore);

    // While away at LIBRARY with unbarred front door, Cimarron house still gets invaded without phantom player damage
    state.phase2Hooks.currentLocation = 'LIBRARY';
    state.house.doorBarred = false;
    const awayHp = state.survival.hp;
    const invadedEvents: string[] = [];
    bus.on('vampire:invaded', (e) => invadedEvents.push(e.entry));
    const homeVamp = state.vampires[1];
    homeVamp.state = 'STALKING';
    homeVamp.pos = { x: FRONT_DOOR_POS.x, y: FRONT_DOOR_POS.y + 8 };

    for (let i = 0; i < 30; i++) {
      updateVampires(state, 0.25, DARK_INDOOR_ZONES, { x: FRONT_DOOR_POS.x, y: FRONT_DOOR_POS.y - 32 }, bus);
    }
    expect(homeVamp.isInsideHouse).toBe(true);
    expect(invadedEvents.length).toBeGreaterThan(0);
    expect(state.survival.hp).toBe(awayHp);
  });

  it('does not leak real sunset/nightfall time on OVERCAST days when wrist watch has stopped', () => {
    const state = createInitialGameState();
    state.started = true;
    state.time.weather = 'OVERCAST';
    state.time.watchStopped = true;
    state.time.watchDisplayMinutes = 900; // Frozen at 15:00
    state.time.timeOfDayMinutes = 1070; // Real time 17:50 -> would arrive after 18:20!
    state.time.phase = 'DUSK';
    state.time.isDaylight = true;
    state.phase2Hooks.jeep.fuel = 80;

    // Because overcast + stopped watch gives no sun clue, canTravelTo must NOT block using real sunset time
    const check = canTravelTo(state, 'SEARS');
    expect(check.ok).toBe(true);
    expect(check.wouldArriveAfterNightfall).toBe(false);
  });
});
