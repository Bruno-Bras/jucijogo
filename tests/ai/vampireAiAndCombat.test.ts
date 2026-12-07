import { describe, expect, it } from 'vitest';
import {
  canVampireReach,
  startOrStopDraggingVampire,
  updateVampires
} from '../../src/ai';
import {
  applyVampireDamage,
  getMuzzleOrigin,
  getSolidWallRects,
  hasLineOfSight,
  isPointInRect,
  isPositionInSunlight,
  tryPlayerAttack
} from '../../src/combat';
import {
  BACK_DOOR_POS,
  BEN_CORTMAN_TAUNTS,
  DARK_INDOOR_ZONES,
  FRONT_DOOR_POS,
  HANGOVER_ACCURACY_MULT,
  MUZZLE_FORWARD_OFFSET_PX,
  MUZZLE_HAND_Y_OFFSET_PX,
  NEVILLE_HOUSE_RECT,
  PISTOL_BASE_DAMAGE,
  PLAYER_SPAWN_POS,
  SUNLIGHT_BURN_DURATION_SECONDS,
  TILE_SIZE,
  UNDEAD_BULLET_STUN_SECONDS,
  WEST_NEIGHBOR_DARK_RECT,
  createInitialGameState
} from '../../src/core/constants';
import { TypedEventBus } from '../../src/core/eventBus';
import type { GameState, VampireEntityState } from '../../src/core/types';

function makeSealedNightState(): GameState {
  const state = createInitialGameState();
  state.time.phase = 'NIGHT';
  state.time.timeOfDayMinutes = 1200; // 20:00
  state.time.isDaylight = false;
  state.house.doorBarred = true;
  state.house.garageDoorClosed = true;
  return state;
}

describe('CombatSystem', () => {
  it('detects rects and sunlight exposure accurately', () => {
    expect(isPointInRect({ x: 250, y: 120 }, NEVILLE_HOUSE_RECT)).toBe(true);
    expect(isPointInRect({ x: 344, y: 340 }, NEVILLE_HOUSE_RECT)).toBe(false);

    // Indoors during day -> not in sunlight
    expect(isPositionInSunlight(PLAYER_SPAWN_POS, true, DARK_INDOOR_ZONES)).toBe(false);
    // Outdoors on Cimarron Street during day -> in sunlight
    expect(isPositionInSunlight({ x: 344, y: 340 }, true, DARK_INDOOR_ZONES)).toBe(true);
    // Outdoors at night -> not in sunlight
    expect(isPositionInSunlight({ x: 344, y: 340 }, false, DARK_INDOOR_ZONES)).toBe(false);
  });

  it('keeps UNDEAD and BEN_CORTMAN alive on BULLET/MELEE (stunned 3s) and kills them with STAKE or SUNLIGHT', () => {
    const bus = new TypedEventBus();
    const damagedEvents: Array<{ immuneToBullet: boolean; killed: boolean }> = [];
    const killedEvents: Array<{ vampireId: string; cause: string }> = [];
    bus.on('vampire:damaged', (e) => damagedEvents.push({ immuneToBullet: e.immuneToBullet, killed: e.killed }));
    bus.on('vampire:killed', (e) => killedEvents.push({ vampireId: e.vampireId, cause: e.cause }));

    const state = makeSealedNightState();
    const undead = state.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    const ben = state.vampires.find((v) => v.type === 'BEN_CORTMAN') as VampireEntityState;

    undead.state = 'STALKING';
    ben.state = 'STALKING';

    const bulletUndead = applyVampireDamage(undead, 'BULLET', 999, 1, bus);
    expect(bulletUndead.killed).toBe(false);
    expect(bulletUndead.immuneToBullet).toBe(true);
    expect(undead.state).toBe('STUNNED');
    expect(undead.stunTimer).toBe(UNDEAD_BULLET_STUN_SECONDS);

    const meleeBen = applyVampireDamage(ben, 'MELEE', 999, 1, bus);
    expect(meleeBen.killed).toBe(false);
    expect(meleeBen.immuneToBullet).toBe(true);
    expect(ben.state).toBe('STUNNED');
    expect(ben.stunTimer).toBe(UNDEAD_BULLET_STUN_SECONDS);
    expect(damagedEvents).toEqual([
      { immuneToBullet: true, killed: false },
      { immuneToBullet: true, killed: false }
    ]);

    // STAKE does NOT kill awake/STUNNED BEN_CORTMAN at night, but DOES kill COMA_DAY UNDEAD
    const stakeStunnedBen = applyVampireDamage(ben, 'STAKE', 100, 1, bus);
    expect(stakeStunnedBen.killed).toBe(false);
    expect(ben.state).toBe('STUNNED');

    undead.state = 'COMA_DAY';
    const stakeComaUndead = applyVampireDamage(undead, 'STAKE', 100, 1, bus);
    expect(stakeComaUndead.killed).toBe(true);
    expect(undead.state).toBe('DEAD');
    expect(undead.hp).toBe(0);

    // SUNLIGHT kills BEN_CORTMAN
    const sunBen = applyVampireDamage(ben, 'SUNLIGHT', 100, 1, bus);
    expect(sunBen.killed).toBe(true);
    expect(ben.state).toBe('DEAD');
    expect(ben.hp).toBe(0);

    expect(killedEvents).toEqual([
      { vampireId: undead.id, cause: 'STAKE' },
      { vampireId: ben.id, cause: 'SUNLIGHT' }
    ]);
  });

  it('blocks pistol and stake attacks through solid walls and stops Ben Cortman night stake exploit', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    const comaVamp = state.vampires[0]; // Inside West Neighbor House at (6.5*16, 10.5*16) = (104, 168)
    comaVamp.state = 'COMA_DAY';

    // Outside west wall of West Neighbor House (wall at col 3 -> x: 48..64)
    const outsideWallPos = { x: 2.5 * TILE_SIZE, y: 10.5 * TILE_SIZE };
    expect(hasLineOfSight(outsideWallPos, comaVamp.pos, state)).toBe(false);

    state.survival.equippedTool = 'pistol';
    state.inventory.pistol_ammo = 5;
    const blockedShot = tryPlayerAttack(state, outsideWallPos, { x: 1, y: 0 }, DARK_INDOOR_ZONES, bus);
    expect(blockedShot.hit).toBe(false);

    // Nighttime melee + stake combo cannot execute Ben Cortman
    const nightState = makeSealedNightState();
    const ben = nightState.vampires.find((v) => v.type === 'BEN_CORTMAN') as VampireEntityState;
    ben.state = 'STALKING';
    ben.pos = { x: 344, y: 310 };
    const outsideNevillePos = { x: 344, y: 292 };
    nightState.survival.equippedTool = 'stake_hammer';
    nightState.inventory.stake = 3;

    const firstHit = tryPlayerAttack(nightState, outsideNevillePos, { x: 0, y: 1 }, DARK_INDOOR_ZONES, bus);
    expect(firstHit.hit).toBe(true);
    expect(firstHit.killed).toBe(false);
    expect(ben.state).toBe('STUNNED');

    const secondHit = tryPlayerAttack(nightState, outsideNevillePos, { x: 0, y: 1 }, DARK_INDOOR_ZONES, bus);
    expect(secondHit.killed).toBe(false);
    expect(ben.state).not.toBe('DEAD');
    expect(nightState.inventory.stake).toBe(3); // Did not waste a stake
  });

  it('recovers STUNNED undead back to STALKING after 3.0s at night', () => {
    const bus = new TypedEventBus();
    const state = makeSealedNightState();
    const undead = state.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    undead.state = 'STALKING';

    applyVampireDamage(undead, 'BULLET', PISTOL_BASE_DAMAGE, 1, bus);
    expect(undead.state).toBe('STUNNED');

    updateVampires(state, 1.5, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(undead.state).toBe('STUNNED');
    expect(undead.stunTimer).toBeCloseTo(1.5, 4);

    updateVampires(state, 1.6, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(undead.state).not.toBe('STUNNED');
    expect(undead.state).not.toBe('DEAD');
  });

  it('kills LIVING_INFECTED with BULLET and scales damage by hangover accuracyMultiplier', () => {
    const bus = new TypedEventBus();
    const state = makeSealedNightState();
    const infected = state.vampires.find((v) => v.type === 'LIVING_INFECTED') as VampireEntityState;
    infected.state = 'STALKING';
    infected.hp = 60;
    infected.maxHp = 60;
    infected.pos = { x: PLAYER_SPAWN_POS.x + 50, y: PLAYER_SPAWN_POS.y };

    // Hangover reduces accuracyMultiplier -> lower pistol damage, infected survives first shot
    state.survival.equippedTool = 'pistol';
    state.survival.accuracyMultiplier = HANGOVER_ACCURACY_MULT;
    state.inventory.pistol_ammo = 5;

    const firstShot = tryPlayerAttack(
      state,
      PLAYER_SPAWN_POS,
      { x: 1, y: 0 },
      DARK_INDOOR_ZONES,
      bus
    );
    expect(firstShot.hit).toBe(true);
    expect(firstShot.killed).toBe(false);
    expect(state.inventory.pistol_ammo).toBe(4);
    expect(infected.hp).toBeCloseTo(60 - PISTOL_BASE_DAMAGE * HANGOVER_ACCURACY_MULT, 4);

    // Without hangover, full accuracy kills remaining HP in 1-2 shots
    state.survival.accuracyMultiplier = 1;
    const secondShot = tryPlayerAttack(
      state,
      PLAYER_SPAWN_POS,
      { x: 1, y: 0 },
      DARK_INDOOR_ZONES,
      bus
    );
    expect(secondShot.hit).toBe(true);
    expect(secondShot.killed).toBe(true);
    expect(infected.state).toBe('DEAD');
    expect(infected.hp).toBe(0);
  });

  it('executes COMA_DAY vampire with stake_hammer and consumes 1 stake', () => {
    const bus = new TypedEventBus();
    const stakeEvents: string[] = [];
    bus.on('combat:stakeDriven', (e) => stakeEvents.push(e.targetId));

    const state = createInitialGameState();
    const comaVamp = state.vampires[0];
    comaVamp.state = 'COMA_DAY';
    const playerPos = { x: comaVamp.pos.x - 12, y: comaVamp.pos.y };
    state.survival.equippedTool = 'stake_hammer';
    state.inventory.stake = 2;

    const result = tryPlayerAttack(state, playerPos, { x: 1, y: 0 }, DARK_INDOOR_ZONES, bus);
    expect(result.hit).toBe(true);
    expect(result.killed).toBe(true);
    expect(comaVamp.state).toBe('DEAD');
    expect(state.inventory.stake).toBe(1);
    expect(stakeEvents).toEqual([comaVamp.id]);

    // Ben Cortman in COMA_DAY inside his shelter: drag gated before sunDiscovered, then works after Cemetery
    const benState = createInitialGameState();
    benState.time.phase = 'DAY';
    benState.time.timeOfDayMinutes = 720;
    benState.time.isDaylight = true;
    const benComa = benState.vampires.find((v) => v.type === 'BEN_CORTMAN')!;
    expect(benComa.state).toBe('COMA_DAY');
    const nearBenInShelter = { x: benComa.pos.x, y: benComa.pos.y - 12 };
    expect(hasLineOfSight(nearBenInShelter, benComa.pos, benState)).toBe(true);
    expect(startOrStopDraggingVampire(benState, nearBenInShelter, bus)).toBe(false);
    benState.phase2Hooks.sunDiscovered = true;
    expect(startOrStopDraggingVampire(benState, nearBenInShelter, bus)).toBe(true);
    expect(benComa.isDragged).toBe(true);
    expect(startOrStopDraggingVampire(benState, nearBenInShelter, bus)).toBe(true);

    benState.survival.equippedTool = 'stake_hammer';
    benState.inventory.stake = 1;
    const stakeBen = tryPlayerAttack(benState, nearBenInShelter, { x: 0, y: 1 }, DARK_INDOOR_ZONES, bus);
    expect(stakeBen.hit).toBe(true);
    expect(stakeBen.killed).toBe(true);
    expect(benComa.state).toBe('DEAD');
  });
});

describe('VampireAI', () => {
  it('gates F-drag before Cemetery sunDiscovered, then drags a COMA_DAY vampire outside into sunlight and burns it to DEAD', () => {
    const bus = new TypedEventBus();
    const killedCauses: string[] = [];
    const hintLogs: string[] = [];
    bus.on('vampire:killed', (e) => killedCauses.push(e.cause));
    bus.on('narrative:log', (e) => hintLogs.push(e.text));

    const state = createInitialGameState();
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 720;
    state.time.isDaylight = true;

    const comaVamp = state.vampires[0];
    const startPos = { x: WEST_NEIGHBOR_DARK_RECT.x + 20, y: WEST_NEIGHBOR_DARK_RECT.y + 20 };
    comaVamp.pos = { ...startPos };
    comaVamp.state = 'COMA_DAY';

    // Before Cemetery (sunDiscovered=false), F-drag is gated with a narrative hint
    expect(startOrStopDraggingVampire(state, startPos, bus)).toBe(false);
    expect(hintLogs.some((t) => t.includes('Cemitério'))).toBe(true);

    state.phase2Hooks.sunDiscovered = true;

    // Cannot drag through solid wall from outside
    const outsideWestWall = { x: WEST_NEIGHBOR_DARK_RECT.x - 10, y: startPos.y };
    expect(startOrStopDraggingVampire(state, outsideWestWall, bus)).toBe(false);

    const picked = startOrStopDraggingVampire(state, startPos, bus);
    expect(picked).toBe(true);
    expect(comaVamp.isDragged).toBe(true);
    expect(state.survival.draggingVampireId).toBe(comaVamp.id);

    // Shooting dragged vampire clears both vampire.isDragged AND survival.draggingVampireId
    state.survival.equippedTool = 'pistol';
    state.inventory.pistol_ammo = 2;
    tryPlayerAttack(state, startPos, { x: 1, y: 0 }, DARK_INDOOR_ZONES, bus);
    expect(comaVamp.isDragged).toBe(false);
    expect(state.survival.draggingVampireId).toBeNull();
    comaVamp.state = 'COMA_DAY';
    comaVamp.stunTimer = 0;
    expect(startOrStopDraggingVampire(state, startPos, bus)).toBe(true);

    // Move Neville outdoors into sunlight while still dragging -> must NOT spam sunBurn every frame
    let sunBurnEmissions = 0;
    bus.on('vampire:sunBurn', () => {
      sunBurnEmissions += 1;
    });
    const sunlitStreetPos = { x: 344, y: 360 };
    for (let f = 0; f < 60; f++) {
      updateVampires(state, 1 / 60, DARK_INDOOR_ZONES, sunlitStreetPos, bus);
    }
    expect(comaVamp.pos.x).toBeGreaterThan(340);
    expect(sunBurnEmissions).toBeGreaterThanOrEqual(1);
    expect(sunBurnEmissions).toBeLessThanOrEqual(2);

    const dropped = startOrStopDraggingVampire(state, sunlitStreetPos, bus);
    expect(dropped).toBe(true);
    expect(comaVamp.isDragged).toBe(false);

    // Sun burns vampire over SUNLIGHT_BURN_DURATION_SECONDS
    updateVampires(state, 0.5, DARK_INDOOR_ZONES, sunlitStreetPos, bus);
    expect(comaVamp.state).toBe('BURNING_IN_SUN');

    updateVampires(state, SUNLIGHT_BURN_DURATION_SECONDS, DARK_INDOOR_ZONES, sunlitStreetPos, bus);
    expect(comaVamp.state).toBe('DEAD');
    expect(killedCauses).toContain('SUNLIGHT');
    expect(state.house.corpsesOnSidewalk).toBe(1);
    expect(state.phase2Hooks.sunTestCompleted).toBe(true);

    // Dragging a COMA_DAY vampire past nightfall wakes it up and releases the drag
    const nightDragState = createInitialGameState();
    nightDragState.phase2Hooks.sunDiscovered = true;
    const sleeper = nightDragState.vampires[1];
    sleeper.state = 'COMA_DAY';
    sleeper.pos = { x: WEST_NEIGHBOR_DARK_RECT.x + 20, y: WEST_NEIGHBOR_DARK_RECT.y + 20 };
    expect(startOrStopDraggingVampire(nightDragState, sleeper.pos, bus)).toBe(true);
    expect(sleeper.isDragged).toBe(true);
    nightDragState.time.phase = 'NIGHT';
    nightDragState.time.timeOfDayMinutes = 1105;
    nightDragState.time.isDaylight = false;
    updateVampires(nightDragState, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(sleeper.isDragged).toBe(false);
    expect(nightDragState.survival.draggingVampireId).toBeNull();
    expect(sleeper.state).not.toBe('COMA_DAY');
  });

  it('retreats Ben Cortman safely at DAWN but burns him if trapped in DAY sunlight', () => {
    const bus = new TypedEventBus();
    const state = createInitialGameState();
    state.time.phase = 'DAWN';
    state.time.timeOfDayMinutes = 335;
    state.time.isDaylight = true;

    const ben = state.vampires.find((v) => v.type === 'BEN_CORTMAN') as VampireEntityState;
    ben.state = 'STALKING';
    ben.pos = { x: FRONT_DOOR_POS.x, y: FRONT_DOOR_POS.y + 60 };
    const startDist = Math.hypot(ben.homePos.x - ben.pos.x, ben.homePos.y - ben.pos.y);

    updateVampires(state, 1.0, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    const afterDist = Math.hypot(ben.homePos.x - ben.pos.x, ben.homePos.y - ben.pos.y);
    expect(afterDist).toBeLessThan(startDist);
    expect(ben.state).not.toBe('DEAD');

    // Now trap Ben in midday sun while stunned
    state.time.phase = 'DAY';
    state.time.timeOfDayMinutes = 720;
    ben.pos = { x: 344, y: 350 };
    ben.state = 'STUNNED';
    ben.stunTimer = 3.0;
    updateVampires(state, SUNLIGHT_BURN_DURATION_SECONDS + 0.1, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(ben.state).toBe('DEAD');
  });

  it('keeps vampires in SIEGE_THROW_ROCK / REPELLED_BY_GARLIC when garlic > 0 and switches to ATTACK_WINDOW when garlic = 0', () => {
    const bus = new TypedEventBus();
    const rockEvents: string[] = [];
    let mirrorBroken = false;
    bus.on('vampire:rockThrown', (e) => rockEvents.push(e.windowId));
    bus.on('house:mirrorBroken', () => {
      mirrorBroken = true;
    });

    const state = makeSealedNightState();
    // Ensure all windows have fresh garlic initially
    for (const w of Object.values(state.house.windows)) {
      w.garlicFreshnessDays = 2;
    }

    const attacker = state.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    const frontWin = state.house.windows['win-front-1'];
    attacker.targetWindowId = 'win-front-1';
    attacker.pos = { x: frontWin.worldPos.x, y: frontWin.worldPos.y + 70 };
    attacker.actionCooldown = 0.1;

    updateVampires(state, 0.5, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(['SIEGE_THROW_ROCK', 'REPELLED_BY_GARLIC']).toContain(attacker.state);
    expect(attacker.state).not.toBe('ATTACK_WINDOW');
    expect(rockEvents).toContain('win-front-1');

    // Expire garlic on win-front-1 -> switches to ATTACK_WINDOW and shatters front mirror
    frontWin.garlicFreshnessDays = 0;
    attacker.pos = { x: frontWin.worldPos.x, y: frontWin.worldPos.y + 20 };
    attacker.actionCooldown = 0;
    const healthBefore = frontWin.woodHealth;

    updateVampires(state, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(attacker.state).toBe('ATTACK_WINDOW');
    expect(frontWin.woodHealth).toBeLessThan(healthBefore);
    expect(state.house.mirrorIntact).toBe(false);
    expect(mirrorBroken).toBe(true);
  });

  it('triggers BREACH_PURSUE and deals contact damage when front door is unbarred', () => {
    const bus = new TypedEventBus();
    const hurtEvents: number[] = [];
    const invadedEvents: string[] = [];
    bus.on('combat:playerHurt', (e) => hurtEvents.push(e.amount));
    bus.on('vampire:invaded', (e) => invadedEvents.push(e.entry));

    const state = makeSealedNightState();
    state.house.doorBarred = false;

    const undead = state.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    undead.pos = { x: PLAYER_SPAWN_POS.x + 10, y: PLAYER_SPAWN_POS.y };
    undead.actionCooldown = 0;
    const hpBefore = state.survival.hp;

    updateVampires(state, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);

    expect(undead.state).toBe('BREACH_PURSUE');
    expect(invadedEvents).toContain('front_door');
    expect(hurtEvents.length).toBeGreaterThan(0);
    expect(state.survival.hp).toBeLessThan(hpBefore);

    // Vampire outside far from front door routes via Grid BFS around SW corner to FRONT_DOOR_POS instead of straight through intact wall
    const wallTestState = makeSealedNightState();
    wallTestState.house.doorBarred = false;
    const outsider = wallTestState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    outsider.isInsideHouse = false;
    outsider.pos = { x: 200, y: 200 }; // West of house exterior
    const playerInsideBedroom = { x: 280, y: 130 };
    updateVampires(wallTestState, 0.5, DARK_INDOOR_ZONES, playerInsideBedroom, bus);
    expect(outsider.state).toBe('BREACH_PURSUE');
    expect(outsider.isInsideHouse).toBe(false);
    // First steps south down col 12 toward SW corner, never straight up-right through bedroom wall
    expect(outsider.pos.y).toBeGreaterThan(200);
    for (let i = 0; i < 15; i++) {
      updateVampires(wallTestState, 0.2, DARK_INDOOR_ZONES, playerInsideBedroom, bus);
    }
    expect(outsider.pos.x).toBeGreaterThan(200);

    // Back window breach while front door barred: street vampire routes around house perimeter and enters through back window
    const backBreachState = makeSealedNightState();
    backBreachState.house.windows['win-back-1'].breached = true;
    backBreachState.house.windows['win-back-1'].woodHealth = 0;
    const streetVamp = backBreachState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    streetVamp.isInsideHouse = false;
    streetVamp.pos = { x: 344, y: 290 };
    for (let i = 0; i < 240; i++) {
      updateVampires(backBreachState, 0.1, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
      if (!streetVamp.isInsideHouse) {
        expect(isPointInRect(streetVamp.pos, NEVILLE_HOUSE_RECT)).toBe(false);
      }
    }
    expect(streetVamp.isInsideHouse).toBe(true);

    // East window attacker from south street reaches win-east-1 without getting stuck
    const eastWinState = makeSealedNightState();
    const eastAttacker = eastWinState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    eastWinState.house.windows['win-east-1'].garlicFreshnessDays = 0;
    eastAttacker.targetWindowId = 'win-east-1';
    eastAttacker.pos = { x: 480, y: 290 };
    for (let i = 0; i < 70; i++) {
      updateVampires(eastWinState, 0.1, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    }
    expect(eastAttacker.state).toBe('ATTACK_WINDOW');
    expect(eastWinState.house.windows['win-east-1'].woodHealth).toBeLessThan(90);

    // Sealed house: vampire north of house pursuing Neville on south sidewalk routes around, never through intact back window
    const sealedOutsideState = makeSealedNightState();
    const backVamp = sealedOutsideState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    backVamp.pos = { x: 376, y: 72 };
    backVamp.isInsideHouse = false;
    const southSidewalkPlayer = { x: 376, y: 280 };
    for (let i = 0; i < 60; i++) {
      updateVampires(sealedOutsideState, 0.1, DARK_INDOOR_ZONES, southSidewalkPlayer, bus);
      expect(isPointInRect(backVamp.pos, NEVILLE_HOUSE_RECT)).toBe(false);
    }

    // Neighbor house obstacles: vampire at (120, 488) chasing (568, 160) makes steady progress around SW corner without oscillating
    const cornerState = makeSealedNightState();
    const cornerVamp = cornerState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    cornerVamp.pos = { x: 120, y: 488 };
    cornerVamp.isInsideHouse = false;
    const nevilleEastSide = { x: 568, y: 160 };
    for (let i = 0; i < 160; i++) {
      updateVampires(cornerState, 0.1, DARK_INDOOR_ZONES, nevilleEastSide, bus);
    }
    expect(cornerVamp.pos.x).toBeGreaterThan(450);
    expect(cornerVamp.pos.y).toBeLessThan(260);

    // No contact damage across greenhouse chainlink fence, and isInsideHouse resets when vampire exits
    const fenceTestState = makeSealedNightState();
    fenceTestState.house.doorBarred = false;
    const fenceVamp = fenceTestState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    fenceVamp.pos = { x: 276, y: 40 }; // Outside west greenhouse fence (col 17 = x:272..288)
    fenceVamp.actionCooldown = 0;
    const playerInsideGreenhouse = { x: 292, y: 40 };
    const hpStart = fenceTestState.survival.hp;
    updateVampires(fenceTestState, 0.1, DARK_INDOOR_ZONES, playerInsideGreenhouse, bus);
    expect(fenceTestState.survival.hp).toBe(hpStart);

    // Vampire inside house that exits to pursue Neville outdoors clears isInsideHouse
    const exitState = makeSealedNightState();
    exitState.house.doorBarred = false;
    const exiter = exitState.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;
    exiter.isInsideHouse = true;
    exiter.pos = { x: 344, y: 235 };
    for (let i = 0; i < 20; i++) {
      updateVampires(exitState, 0.1, DARK_INDOOR_ZONES, { x: 344, y: 310 }, bus);
    }
    expect(exiter.isInsideHouse).toBe(false);

    // Midnight rollover (00:05 of day 2) must NOT spawn duplicate reinforcements for the same night
    const midnightState = makeSealedNightState();
    midnightState.time.day = 1;
    midnightState.time.timeOfDayMinutes = 1400; // 23:20
    // Simulate having executed 2 daytime sleepers so night wave spawns vamp-night-d1-*
    midnightState.vampires[0].state = 'DEAD';
    midnightState.vampires[1].state = 'DEAD';
    updateVampires(midnightState, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    // Kill one night stalker
    const stalker = midnightState.vampires.find((v) => v.id.startsWith('vamp-night-d1-'))!;
    expect(stalker).toBeDefined();
    stalker.state = 'DEAD';
    const countAfterKill = midnightState.vampires.length;
    // Advance past midnight into day 2 00:10
    midnightState.time.day = 2;
    midnightState.time.timeOfDayMinutes = 10;
    updateVampires(midnightState, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(midnightState.vampires.length).toBe(countAfterKill);
  });

  it('triggers SABOTAGE_GENERATOR when garage door is open and generator is running', () => {
    const bus = new TypedEventBus();
    let generatorShutDown = false;
    bus.on('house:generatorStateChanged', (e) => {
      if (!e.running) generatorShutDown = true;
    });

    const state = makeSealedNightState();
    state.house.garageDoorClosed = false;
    state.house.generatorRunning = true;
    state.house.turntablePlaying = true;
    state.house.generatorHealth = 100;

    const infected = state.vampires.find((v) => v.type === 'LIVING_INFECTED') as VampireEntityState;
    infected.pos = {
      x: state.house.generatorWorldPos.x - 10,
      y: state.house.generatorWorldPos.y
    };
    infected.actionCooldown = 0;

    updateVampires(state, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);

    expect(infected.state).toBe('SABOTAGE_GENERATOR');
    expect(state.house.generatorHealth).toBeLessThan(100);
    expect(state.house.generatorRunning).toBe(false);
    expect(state.house.freezerPowered).toBe(false);
    expect(state.house.turntablePlaying).toBe(false);
    expect(generatorShutDown).toBe(true);
  });

  it('makes Ben Cortman emit "Sai de casa, Neville!" at night and drain sanity (mitigated by soundproofing)', () => {
    const bus = new TypedEventBus();
    const taunts: string[] = [];
    bus.on('vampire:taunt', (e) => taunts.push(e.text));

    const state = makeSealedNightState();
    const sanityStart = state.survival.sanity;
    updateVampires(state, 0.5, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);

    expect(taunts[0]).toBe(BEN_CORTMAN_TAUNTS[0]);
    expect(taunts[0]).toBe('Sai de casa, Neville!');
    const drainNoSoundproofing = sanityStart - state.survival.sanity;
    expect(drainNoSoundproofing).toBeGreaterThan(0);

    // With soundproofing installed, sanity drain per taunt is 75% smaller
    const stateProof = makeSealedNightState();
    stateProof.house.soundproofingInstalled = true;
    const sanityProofStart = stateProof.survival.sanity;
    updateVampires(stateProof, 0.5, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    const drainWithSoundproofing = sanityProofStart - stateProof.survival.sanity;

    expect(drainWithSoundproofing).toBeCloseTo(drainNoSoundproofing * 0.25, 4);
  });

  it('resets sunExposureTimer across nightfall so partial dusk burns do not carry into dawn', () => {
    const state = createInitialGameState();
    const undead = state.vampires.find((v) => v.type === 'UNDEAD') as VampireEntityState;

    // 18:19 (dusk, sun still lethal) — drag undead into street sunlight for 1.0s
    state.phase2Hooks.sunDiscovered = true;
    state.time.timeOfDayMinutes = 1099;
    state.time.phase = 'DUSK';
    state.time.isDaylight = true;
    const dragged = startOrStopDraggingVampire(state, { x: undead.pos.x, y: undead.pos.y - 10 });
    expect(dragged).toBe(true);

    const sunlitStreet = { x: 344, y: 360 };
    for (let i = 0; i < 60; i++) {
      updateVampires(state, 1 / 60, DARK_INDOOR_ZONES, sunlitStreet);
    }
    expect(undead.sunExposureTimer).toBeGreaterThan(0.95);
    expect(undead.state).not.toBe('DEAD');

    // 18:20 (nightfall, sun no longer lethal) — timer must reset to 0 and vampire wakes cleanly
    state.time.timeOfDayMinutes = 1100;
    state.time.phase = 'NIGHT';
    state.time.isDaylight = false;
    updateVampires(state, 1 / 60, DARK_INDOOR_ZONES, sunlitStreet);

    expect(undead.isDragged).toBe(false);
    expect(undead.sunExposureTimer).toBe(0);
    expect(undead.state).toBe('BREACH_PURSUE');

    // 05:30 dawn — needs full SUNLIGHT_BURN_DURATION_SECONDS to die, not leftover partial progress
    state.time.timeOfDayMinutes = 330;
    state.time.phase = 'DAWN';
    state.time.isDaylight = true;
    const partialFrames = Math.floor((SUNLIGHT_BURN_DURATION_SECONDS - 0.5) * 60);
    for (let i = 0; i < partialFrames; i++) {
      updateVampires(state, 1 / 60, DARK_INDOOR_ZONES, sunlitStreet);
    }
    expect(undead.state).not.toBe('DEAD');
  });

  it('seals Neville house and back door (col 20, row 6) against BFS when barred, and allows breach when unbarred at night', () => {
    const bus = new TypedEventBus();
    const sealed = makeSealedNightState();
    sealed.house.backDoorBarred = true;
    sealed.house.garageDoorClosed = true;

    const streetPos = { x: 344, y: 340 };
    const workshopInsidePos = { x: BACK_DOOR_POS.x, y: BACK_DOOR_POS.y + 24 };
    const garageInsidePos = { x: 31.5 * TILE_SIZE, y: 12.5 * TILE_SIZE };

    // Sealed house: BFS from street cannot reach inside workshop, bedroom, or garage
    expect(canVampireReach(sealed, streetPos, PLAYER_SPAWN_POS)).toBe(false);
    expect(canVampireReach(sealed, streetPos, workshopInsidePos)).toBe(false);
    expect(canVampireReach(sealed, streetPos, garageInsidePos)).toBe(false);

    // Every non-door/non-window perimeter tile blocks LOS too
    expect(hasLineOfSight({ x: BACK_DOOR_POS.x, y: BACK_DOOR_POS.y - 24 }, workshopInsidePos, sealed)).toBe(false);
    expect(getSolidWallRects(sealed).some((r) => isPointInRect(BACK_DOOR_POS, r))).toBe(true);

    // Unbarred back door at night allows BFS reachability through greenhouse gate (col 21, row 2) -> back door (col 20, row 6)
    sealed.house.backDoorBarred = false;
    expect(canVampireReach(sealed, streetPos, workshopInsidePos)).toBe(true);
    expect(canVampireReach(sealed, streetPos, PLAYER_SPAWN_POS)).toBe(true);
    expect(hasLineOfSight({ x: BACK_DOOR_POS.x, y: BACK_DOOR_POS.y - 24 }, workshopInsidePos, sealed)).toBe(true);

    const invaded: string[] = [];
    bus.on('vampire:invaded', (e) => invaded.push(e.entry));
    const vamp = sealed.vampires.find((v) => v.type === 'UNDEAD')!;
    vamp.pos = { x: BACK_DOOR_POS.x, y: BACK_DOOR_POS.y + 12 };
    updateVampires(sealed, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(vamp.state).toBe('BREACH_PURSUE');
    expect(invaded).toContain('back_door');
  });

  it('computes muzzle origin and emits combat:hit, combat:stakeSwing, and directional combat:playerHurt', () => {
    const bus = new TypedEventBus();
    const pistolFroms: Array<{ x: number; y: number }> = [];
    const hitEvents: Array<{ targetId: string; immune: boolean; killed: boolean }> = [];
    const swingEvents: Array<{ hit: boolean }> = [];
    const hurtEvents: Array<{ pos: { x: number; y: number }; fromDir: { x: number; y: number } }> = [];

    bus.on('combat:pistolFired', (e) => pistolFroms.push(e.from));
    bus.on('combat:hit', (e) => hitEvents.push({ targetId: e.targetId, immune: e.immune, killed: e.killed }));
    bus.on('combat:stakeSwing', (e) => swingEvents.push({ hit: e.hit }));
    bus.on('combat:playerHurt', (e) => hurtEvents.push({ pos: e.pos, fromDir: e.fromDir }));

    const playerPos = { x: 300, y: 200 };
    const muzzleRight = getMuzzleOrigin(playerPos, { x: 1, y: 0 });
    expect(muzzleRight.x).toBeCloseTo(playerPos.x + MUZZLE_FORWARD_OFFSET_PX, 5);
    expect(muzzleRight.y).toBeCloseTo(playerPos.y + MUZZLE_HAND_Y_OFFSET_PX, 5);

    const state = makeSealedNightState();
    const undead = state.vampires.find((v) => v.type === 'UNDEAD')!;
    undead.state = 'STALKING';
    undead.pos = { x: 350, y: 200 };
    state.survival.equippedTool = 'pistol';
    state.inventory.pistol_ammo = 3;

    tryPlayerAttack(state, playerPos, { x: 1, y: 0 }, DARK_INDOOR_ZONES, bus);
    expect(pistolFroms[0]).toEqual(muzzleRight);
    expect(hitEvents[0]).toEqual({ targetId: undead.id, immune: true, killed: false });

    // Stake swing miss & hit
    state.survival.equippedTool = 'stake_hammer';
    tryPlayerAttack(state, { x: 100, y: 100 }, { x: 0, y: 1 }, DARK_INDOOR_ZONES, bus);
    expect(swingEvents[0].hit).toBe(false);

    // Vampire melee emits playerHurt with pos and normalized fromDir
    state.house.doorBarred = false;
    undead.state = 'STALKING';
    undead.stunTimer = 0;
    undead.actionCooldown = 0;
    undead.pos = { x: PLAYER_SPAWN_POS.x + 10, y: PLAYER_SPAWN_POS.y };
    updateVampires(state, 0.2, DARK_INDOOR_ZONES, PLAYER_SPAWN_POS, bus);
    expect(hurtEvents.length).toBeGreaterThan(0);
    expect(hurtEvents[0].pos).toEqual(PLAYER_SPAWN_POS);
    expect(hurtEvents[0].fromDir.x).toBeCloseTo(-1, 4);
    expect(hurtEvents[0].fromDir.y).toBeCloseTo(0, 4);
  });
});
