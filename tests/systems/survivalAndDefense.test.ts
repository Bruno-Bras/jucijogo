import { describe, expect, it } from 'vitest';
import {
  DAWN_MINUTE,
  FREEZER_SPOIL_HOURS,
  GAME_MINUTES_PER_REAL_SECOND,
  GARLIC_MAX_DAYS,
  GENERATOR_FUEL_PER_GAME_HOUR,
  GREENHOUSE_MAX_PLANTS,
  HANGOVER_ACCURACY_MULT,
  HANGOVER_SPEED_MULT,
  HANGOVER_WAKE_MINUTE,
  WATCH_MAX_MINUTES,
  WHISKEY_SANITY_BOOST,
  WINDOW_MAX_HEALTH,
  createInitialGameState
} from '../../src/core/constants';
import { TypedEventBus } from '../../src/core/eventBus';
import {
  addItem,
  consumeItem,
  consumeItems,
  craftRecipe,
  damageWindow,
  disposeCorpse,
  getWeatherForDay,
  hangGarlicOnWindow,
  harvestGreenhouse,
  hasItems,
  isHouseSafeForSleep,
  refuelGenerator,
  repairGenerator,
  repairWindow,
  sleepUntilDawn,
  toggleDoorBar,
  toggleGarageDoor,
  toggleGenerator,
  toggleTurntable,
  updateHouseSystems,
  updateSurvival,
  updateTimeWeather,
  windWatch
} from '../../src/systems';

describe('TimeWeatherSystem', () => {
  it('advances time at 2.4 game min/s and transitions DAWN -> DAY -> DUSK -> NIGHT', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const phases: string[] = [];
    const logs: string[] = [];

    bus.on('time:phaseChanged', (p) => phases.push(`${p.phase}:${p.isDaylight}`));
    bus.on('narrative:log', (l) => logs.push(l.text));

    expect(state.time.phase).toBe('DAWN');
    expect(state.time.isDaylight).toBe(true);

    // 25 real seconds = 60 game minutes -> 05:30 + 60 = 06:30 (390) => DAY
    updateTimeWeather(state, 25, bus);
    expect(state.time.timeOfDayMinutes).toBeCloseTo(390, 5);
    expect(state.time.phase).toBe('DAY');
    expect(state.time.isDaylight).toBe(true);

    // Advance to 17:00 (1020): +630 game min = 262.5 real sec
    updateTimeWeather(state, 630 / GAME_MINUTES_PER_REAL_SECOND, bus);
    expect(state.time.phase).toBe('DUSK');
    expect(state.time.isDaylight).toBe(true);

    // Advance to 18:20 (1100): +80 game min
    updateTimeWeather(state, 80 / GAME_MINUTES_PER_REAL_SECOND, bus);
    expect(state.time.phase).toBe('NIGHT');
    expect(state.time.isDaylight).toBe(false);

    expect(phases).toEqual(['DAY:true', 'DUSK:true', 'NIGHT:false']);
    expect(logs.length).toBe(3);
  });

  it('freezes wristwatch silently when unwound and resyncs when wound', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const stoppedEvents: number[] = [];
    const narrativeLogs: string[] = [];

    bus.on('time:watchStopped', (e) => stoppedEvents.push(e.frozenAtMinutes));
    bus.on('narrative:log', (e) => narrativeLogs.push(e.text));

    state.time.watchWoundMinutesRemaining = 24; // 10 real seconds left
    updateTimeWeather(state, 10, bus);

    expect(state.time.watchStopped).toBe(true);
    expect(state.time.watchWoundMinutesRemaining).toBe(0);
    expect(state.time.watchDisplayMinutes).toBeCloseTo(354, 5);
    expect(stoppedEvents).toHaveLength(1);
    expect(narrativeLogs).toHaveLength(0); // silent!

    // Advance another 100 real seconds (240 game min): real time moves, watch stays frozen
    updateTimeWeather(state, 100, bus);
    expect(state.time.timeOfDayMinutes).toBeCloseTo(594, 5);
    expect(state.time.watchDisplayMinutes).toBeCloseTo(354, 5);
    expect(stoppedEvents).toHaveLength(1); // does not re-emit

    // Wind watch: restores 1440 min and syncs display
    windWatch(state, bus);
    expect(state.time.watchStopped).toBe(false);
    expect(state.time.watchWoundMinutesRemaining).toBe(WATCH_MAX_MINUTES);
    expect(state.time.watchDisplayMinutes).toBeCloseTo(594, 5);
  });

  it('rotates weather across days including CLEAR, OVERCAST, and DUST_STORM', () => {
    expect(getWeatherForDay(1)).toBe('CLEAR');
    expect(getWeatherForDay(2)).toBe('OVERCAST');
    expect(getWeatherForDay(3)).toBe('CLEAR');
    expect(getWeatherForDay(4)).toBe('DUST_STORM');
    expect(getWeatherForDay(8)).toBe('DUST_STORM');
  });

  it('blocks sleep if house is unsafe; otherwise advances day, decays garlic, grows greenhouse', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const fadedWindows: string[] = [];
    const warnings: string[] = [];

    bus.on('house:garlicFaded', (e) => fadedWindows.push(e.windowId));
    bus.on('narrative:log', (e) => {
      if (e.severity === 'warning') warnings.push(e.text);
    });

    // Cannot sleep during DAWN / DAY
    expect(state.time.phase).toBe('DAWN');
    expect(sleepUntilDawn(state, true, bus)).toBe(false);
    expect(state.time.day).toBe(1);

    // Unsafe because doorBarred is false at night
    state.time.timeOfDayMinutes = 1200;
    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    expect(isHouseSafeForSleep(state)).toBe(false);
    expect(sleepUntilDawn(state, isHouseSafeForSleep(state), bus)).toBe(false);
    expect(state.time.day).toBe(1);
    expect(warnings.length).toBeGreaterThan(0);

    // Bar door -> safe (unless garage open or intruder inside)
    toggleDoorBar(state, bus);
    expect(isHouseSafeForSleep(state)).toBe(true);
    state.house.garageDoorClosed = false;
    expect(isHouseSafeForSleep(state)).toBe(false);
    state.house.garageDoorClosed = true;
    state.vampires[0].isInsideHouse = true;
    expect(isHouseSafeForSleep(state)).toBe(false);
    state.vampires[0].isInsideHouse = false;

    const slept = sleepUntilDawn(state, isHouseSafeForSleep(state), bus);
    expect(slept).toBe(true);
    expect(state.time.day).toBe(2);
    expect(state.time.timeOfDayMinutes).toBe(DAWN_MINUTE);
    expect(state.time.weather).toBe('OVERCAST');
    expect(state.time.phase).toBe('DAWN');
    expect(state.time.isDaylight).toBe(true);

    // Sleeping at 02:00 on Day 2 (after midnight already incremented day) stays on Day 2
    state.time.timeOfDayMinutes = 120;
    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    expect(sleepUntilDawn(state, isHouseSafeForSleep(state), bus)).toBe(true);
    expect(state.time.day).toBe(2);
    expect(state.time.timeOfDayMinutes).toBe(DAWN_MINUTE);

    // Garlic decayed by 1 day (win-front-2 and win-west-2 started at 1 -> now 0 and faded)
    expect(state.house.windows['win-front-1'].garlicFreshnessDays).toBe(1);
    expect(state.house.windows['win-front-2'].garlicFreshnessDays).toBe(0);
    expect(state.house.windows['win-back-1'].garlicFreshnessDays).toBe(2);
    expect(fadedWindows).toContain('win-front-2');
    expect(fadedWindows).toContain('win-west-2');

    // Greenhouse grew from 2 -> 4 (GREENHOUSE_MAX_PLANTS)
    expect(state.house.garlicPlantsReady).toBe(GREENHOUSE_MAX_PLANTS);
  });

  it('triggers hangover (10:00 wake + penalties) after >2 nighttime whiskey doses, ignores daytime doses, and advances generator/freezer on sleep', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    let hangoverEvents = 0;
    bus.on('survival:hangoverTriggered', () => {
      hangoverEvents += 1;
    });

    // Daytime whiskey does not increment nighttime binge counter
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 720;
    state.survival.sanity = 10;
    state.inventory.whiskey = 4;
    expect(consumeItem(state, 'whiskey', bus)).toBe(true);
    expect(state.survival.whiskeyDosesTonight).toBe(0);

    // Nighttime doses trigger 10:00 hangover
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1260; // 21:00
    state.time.isDaylight = false;
    toggleDoorBar(state, bus);
    const fuelBeforeSleep = state.house.generatorFuel;

    expect(consumeItem(state, 'whiskey', bus)).toBe(true);
    expect(state.survival.sanity).toBe(10 + WHISKEY_SANITY_BOOST * 2); // 80
    expect(consumeItem(state, 'whiskey', bus)).toBe(true);
    expect(state.survival.sanity).toBe(100);
    expect(consumeItem(state, 'whiskey', bus)).toBe(true);
    expect(state.survival.whiskeyDosesTonight).toBe(3);

    expect(sleepUntilDawn(state, true, bus)).toBe(true);
    expect(hangoverEvents).toBe(1);
    expect(state.time.timeOfDayMinutes).toBe(HANGOVER_WAKE_MINUTE); // 10:00
    expect(state.time.phase).toBe('DAY');
    expect(state.survival.hangoverActive).toBe(true);
    expect(state.survival.accuracyMultiplier).toBe(HANGOVER_ACCURACY_MULT);
    expect(state.survival.moveSpeedMultiplier).toBe(HANGOVER_SPEED_MULT);
    expect(state.survival.whiskeyDosesTonight).toBe(0);
    // Generator consumed fuel during 13h sleep
    expect(state.house.generatorFuel).toBeLessThan(fuelBeforeSleep);

    // Ben Cortman was outside during the night siege -> returned safely to shelter on 10:00 hangover wake
    const ben = state.vampires.find((v) => v.type === 'BEN_CORTMAN')!;
    expect(ben.state).toBe('COMA_DAY');
    expect(ben.pos).toEqual(ben.homePos);

    // Next night, sleep sober -> hangover clears and wakes at 05:30
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1200;
    state.time.isDaylight = false;
    expect(sleepUntilDawn(state, true, bus)).toBe(true);
    expect(state.time.timeOfDayMinutes).toBe(DAWN_MINUTE);
    expect(state.survival.hangoverActive).toBe(false);
    expect(state.survival.accuracyMultiplier).toBe(1);
    expect(state.survival.moveSpeedMultiplier).toBe(1);

    // All-nighter past dawn resets whiskeyDosesTonight
    state.time.phase = 'NIGHT';
    state.time.timeOfDayMinutes = 1430;
    state.time.isDaylight = false;
    state.inventory.whiskey = 1;
    expect(consumeItem(state, 'whiskey', bus)).toBe(true);
    expect(state.survival.whiskeyDosesTonight).toBe(1);
    updateTimeWeather(state, (350 / GAME_MINUTES_PER_REAL_SECOND), bus); // roll past 05:30 DAWN
    expect(state.time.phase).toBe('DAWN');
    expect(state.survival.whiskeyDosesTonight).toBe(0);
  });
});

describe('SurvivalSystem', () => {
  it('drains thirst faster outdoors during DUST_STORM and restores sanity with classical music', () => {
    const bus = new TypedEventBus();

    const clearState = createInitialGameState();
    clearState.survival.isIndoors = false;
    clearState.time.weather = 'CLEAR';

    const dustState = createInitialGameState();
    dustState.survival.isIndoors = false;
    dustState.time.weather = 'DUST_STORM';

    updateSurvival(clearState, 20, bus);
    updateSurvival(dustState, 20, bus);

    expect(dustState.survival.thirst).toBeLessThan(clearState.survival.thirst);

    // Classical music restores sanity when generatorRunning && turntablePlaying
    const musicState = createInitialGameState();
    musicState.survival.sanity = 50;
    musicState.time.phase = 'NIGHT';
    musicState.time.isDaylight = false;
    expect(toggleTurntable(musicState, bus)).toBe(true);

    updateSurvival(musicState, 20, bus);
    expect(musicState.survival.sanity).toBeGreaterThan(50);
  });

  it('mitigates night siege/Ben Cortman sanity drain by 75% when soundproofing is installed', () => {
    const bus = new TypedEventBus();

    const baseState = createInitialGameState();
    baseState.time.phase = 'NIGHT';
    baseState.time.isDaylight = false;
    baseState.house.generatorRunning = true; // isolate siege drain (no darkness drain)
    baseState.survival.sanity = 80;

    const proofedState = createInitialGameState();
    proofedState.time.phase = 'NIGHT';
    proofedState.time.isDaylight = false;
    proofedState.house.generatorRunning = true;
    proofedState.house.soundproofingInstalled = true;
    proofedState.survival.sanity = 80;

    updateSurvival(baseState, 10, bus);
    updateSurvival(proofedState, 10, bus);

    const baseLoss = 80 - baseState.survival.sanity;
    const proofedLoss = 80 - proofedState.survival.sanity;
    expect(baseLoss).toBeGreaterThan(0);
    expect(proofedLoss).toBeCloseTo(baseLoss * 0.25, 5);
  });

  it('drains sanity from darkness, sidewalk corpses, and peephole staring > 5s, triggering INSANITY game over', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const gameOvers: string[] = [];
    bus.on('survival:gameOver', (e) => gameOvers.push(e.reason));

    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    state.house.generatorRunning = false;
    state.house.corpsesOnSidewalk = 3;
    state.survival.staringPeepholeSeconds = 8;
    state.survival.sanity = 2;

    updateSurvival(state, 5, bus);
    expect(state.survival.sanity).toBe(0);
    expect(state.survival.alive).toBe(false);
    expect(state.survival.gameOverReason).toBe('INSANITY');
    expect(gameOvers).toEqual(['INSANITY']);
  });

  it('handles food spoilage penalty on frozen_steak and DIED game over', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const gameOvers: string[] = [];
    bus.on('survival:gameOver', (e) => gameOvers.push(e.reason));

    state.house.frozenFoodSpoiled = true;
    state.survival.hp = 15;
    state.inventory.frozen_steak = 1;

    expect(consumeItem(state, 'frozen_steak', bus)).toBe(true);
    expect(state.survival.hp).toBe(0);
    expect(state.survival.alive).toBe(false);
    expect(state.survival.gameOverReason).toBe('DIED');
    expect(gameOvers).toEqual(['DIED']);
  });
});

describe('HouseDefenseSystem', () => {
  it('handles window damage, breach, repair, and hanging garlic', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    const breached: string[] = [];
    bus.on('house:windowBreached', (e) => breached.push(e.windowId));

    toggleDoorBar(state, bus);
    expect(isHouseSafeForSleep(state)).toBe(true);

    // Damage win-front-1 to 0 -> breached
    damageWindow(state, 'win-front-1', 100, 'claw', bus);
    expect(state.house.windows['win-front-1'].woodHealth).toBe(0);
    expect(state.house.windows['win-front-1'].breached).toBe(true);
    expect(breached).toEqual(['win-front-1']);
    expect(isHouseSafeForSleep(state)).toBe(false);

    // Repair costs 1 wood_plank -> 100 health & not breached
    const planksBefore = state.inventory.wood_plank;
    expect(repairWindow(state, 'win-front-1', bus)).toBe(true);
    expect(state.inventory.wood_plank).toBe(planksBefore - 1);
    expect(state.house.windows['win-front-1'].woodHealth).toBe(WINDOW_MAX_HEALTH);
    expect(state.house.windows['win-front-1'].breached).toBe(false);
    expect(isHouseSafeForSleep(state)).toBe(true);

    // Hang garlic -> 3 days
    state.house.windows['win-front-2'].garlicFreshnessDays = 0;
    expect(hangGarlicOnWindow(state, 'win-front-2', bus)).toBe(true);
    expect(state.house.windows['win-front-2'].garlicFreshnessDays).toBe(GARLIC_MAX_DAYS);
  });

  it('depletes generator fuel, shuts down freezer & turntable, and spoils frozen food after 24h', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();
    let spoiledEvents = 0;
    const turntableStates: boolean[] = [];

    bus.on('house:foodSpoiled', () => {
      spoiledEvents += 1;
    });
    bus.on('house:turntableToggled', (e) => turntableStates.push(e.playing));

    expect(toggleTurntable(state, bus)).toBe(true);
    expect(state.house.turntablePlaying).toBe(true);

    // Set fuel for 10 game hours, then advance 20 game hours -> only 10h offline (not 24h spoiled)
    state.house.generatorFuel = GENERATOR_FUEL_PER_GAME_HOUR * 10;
    updateHouseSystems(state, 20 * 25, bus); // 20 game hours

    expect(state.house.generatorFuel).toBe(0);
    expect(state.house.generatorRunning).toBe(false);
    expect(state.house.freezerPowered).toBe(false);
    expect(state.house.turntablePlaying).toBe(false);
    expect(state.house.freezerOfflineHours).toBeCloseTo(10, 4);
    expect(state.house.frozenFoodSpoiled).toBe(false);
    expect(turntableStates).toEqual([true, false]);

    // Cannot turn turntable on without generator
    expect(toggleTurntable(state, bus)).toBe(false);

    // Advance remaining 14+ game hours offline -> reaches 24h and food spoils
    updateHouseSystems(state, 15 * 25, bus);
    expect(state.house.freezerOfflineHours).toBeGreaterThanOrEqual(FREEZER_SPOIL_HOURS);
    expect(state.house.frozenFoodSpoiled).toBe(true);
    expect(spoiledEvents).toBe(1);

    // Refuel, repair (if needed), and restart generator
    state.house.generatorHealth = 40;
    expect(repairGenerator(state, bus)).toBe(true);
    expect(state.house.generatorHealth).toBe(100);
    expect(refuelGenerator(state, bus)).toBe(true);
    expect(state.house.generatorFuel).toBe(50);
    expect(toggleGenerator(state, bus)).toBe(true);
    expect(state.house.generatorRunning).toBe(true);
    expect(state.house.freezerPowered).toBe(true);
    expect(state.house.freezerOfflineHours).toBe(0);
  });

  it('handles garage toggle, greenhouse harvest, and corpse disposal', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();

    expect(toggleGarageDoor(state, bus)).toBe(false);
    expect(state.house.garageDoorClosed).toBe(false);

    const bulbsBefore = state.inventory.garlic_bulb;
    expect(harvestGreenhouse(state, bus)).toBe(true);
    expect(state.inventory.garlic_bulb).toBe(bulbsBefore + 2);
    expect(state.house.garlicPlantsReady).toBe(0);

    state.house.corpsesOnSidewalk = 2;
    expect(disposeCorpse(state, bus)).toBe(true);
    expect(state.house.corpsesOnSidewalk).toBe(1);
  });
});

describe('CraftingInventorySystem', () => {
  it('supports pure inventory helpers and all 4 crafting recipes', () => {
    const state = createInitialGameState();
    const bus = new TypedEventBus();

    expect(hasItems(state.inventory, { wood_plank: 4, cloth_foam: 1 })).toBe(true);
    expect(consumeItems(state.inventory, { wood_plank: 3, cloth_foam: 99 })).toBe(false);
    // Atomic failure: wood_plank unchanged
    expect(state.inventory.wood_plank).toBe(4);

    // craft_stake: 1 wood_plank -> 2 stake
    const stakesBefore = state.inventory.stake;
    expect(craftRecipe(state, 'craft_stake', bus)).toBe(true);
    expect(state.inventory.wood_plank).toBe(3);
    expect(state.inventory.stake).toBe(stakesBefore + 2);

    // craft_garlic_necklace: 2 garlic_bulb -> 1 garlic_necklace
    const necklacesBefore = state.inventory.garlic_necklace;
    expect(craftRecipe(state, 'craft_garlic_necklace', bus)).toBe(true);
    expect(state.inventory.garlic_bulb).toBe(0);
    expect(state.inventory.garlic_necklace).toBe(necklacesBefore + 1);

    // craft_soundproofing: 3 wood_plank + 2 cloth_foam
    addItem(state.inventory, 'cloth_foam', 1); // now 2 cloth_foam, 3 wood_plank
    expect(craftRecipe(state, 'craft_soundproofing', bus)).toBe(true);
    expect(state.house.soundproofingInstalled).toBe(true);
    expect(state.inventory.wood_plank).toBe(0);
    expect(state.inventory.cloth_foam).toBe(0);
    // Duplicate install blocked
    expect(craftRecipe(state, 'craft_soundproofing', bus)).toBe(false);

    // cook_steak: consumes 1 frozen_steak, restores hunger + sanity when not spoiled
    state.survival.hunger = 20;
    state.survival.sanity = 50;
    expect(craftRecipe(state, 'cook_steak', bus)).toBe(true);
    expect(state.inventory.frozen_steak).toBe(1);
    expect(state.survival.hunger).toBe(75);
    expect(state.survival.sanity).toBe(60);

    // Spoiled steak cannot be cooked
    state.house.frozenFoodSpoiled = true;
    expect(craftRecipe(state, 'cook_steak', bus)).toBe(false);
    expect(state.inventory.frozen_steak).toBe(1);
  });
});
